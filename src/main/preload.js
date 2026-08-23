/*
 * Copyright 2026 Dennis Michael Heine. All rights reserved.
 * Proprietary software. See LICENSE.md for the End User License Agreement.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bookmarkNews', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  refreshBookmarks: (browserIds) => ipcRenderer.invoke('bookmarks:refresh', browserIds),
  openBookmark: (url) => ipcRenderer.invoke('bookmark:open', url),
  showBookmarkContextMenu: (url) => ipcRenderer.invoke('bookmark:show-context-menu', url),
  onMetadataUpdated: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on('metadata:updated', handler);
    return () => ipcRenderer.removeListener('metadata:updated', handler);
  },
  onBookmarkHidden: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on('bookmark:hidden', handler);
    return () => ipcRenderer.removeListener('bookmark:hidden', handler);
  },
  onBookmarkDeleted: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on('bookmark:deleted', handler);
    return () => ipcRenderer.removeListener('bookmark:deleted', handler);
  },
  onBookmarkDeleting: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on('bookmark:deleting', handler);
    return () => ipcRenderer.removeListener('bookmark:deleting', handler);
  },
  onBookmarkFolderChanged: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on('bookmark:folder-changed', handler);
    return () => ipcRenderer.removeListener('bookmark:folder-changed', handler);
  },
  listFolders: () => ipcRenderer.invoke('folders:list'),
  createFolder: (browserId, parentPath, name) => ipcRenderer.invoke('folders:create', browserId, parentPath, name),
  renameFolder: (browserId, folderPath, newName) => ipcRenderer.invoke('folders:rename', browserId, folderPath, newName),
  deleteFolder: (browserId, folderPath) => ipcRenderer.invoke('folders:delete', browserId, folderPath),
  moveBookmarkToFolder: (browserId, url, targetFolderPath) => ipcRenderer.invoke('folders:move-bookmark', browserId, url, targetFolderPath)
});