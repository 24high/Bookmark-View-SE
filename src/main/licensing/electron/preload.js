'use strict';
// Bridge for the licensing registration window. contextIsolation stays on and
// the renderer gets exactly these five calls, nothing else.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('licensing', {
  context: () => ipcRenderer.invoke('licensekit:context'),
  activate: (email, key) => ipcRenderer.invoke('licensekit:activate', { email, key }),
  offlineChallenge: (email, key) => ipcRenderer.invoke('licensekit:offline-challenge', { email, key }),
  offlineActivate: (response) => ipcRenderer.invoke('licensekit:offline-activate', { response }),
  open: (what) => ipcRenderer.invoke('licensekit:open', what),
  exit: () => ipcRenderer.invoke('licensekit:exit'),
  done: () => ipcRenderer.invoke('licensekit:done'),
});
