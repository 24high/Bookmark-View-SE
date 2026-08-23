'use strict';
// GENERATED from preload.js by tools/build-registration-html.py.
// Edit that file, then re-run the script. Do not edit this one.

module.exports = "'use strict';\n// Bridge for the licensing registration window. contextIsolation stays on and\n// the renderer gets exactly these five calls, nothing else.\n\nconst { contextBridge, ipcRenderer } = require('electron');\n\ncontextBridge.exposeInMainWorld('licensing', {\n  context: () => ipcRenderer.invoke('licensekit:context'),\n  activate: (email, key) => ipcRenderer.invoke('licensekit:activate', { email, key }),\n  offlineChallenge: (email, key) => ipcRenderer.invoke('licensekit:offline-challenge', { email, key }),\n  offlineActivate: (response) => ipcRenderer.invoke('licensekit:offline-activate', { response }),\n  open: (what) => ipcRenderer.invoke('licensekit:open', what),\n  exit: () => ipcRenderer.invoke('licensekit:exit'),\n  done: () => ipcRenderer.invoke('licensekit:done'),\n});\n";
