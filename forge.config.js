/*
 * Copyright 2026 Dennis Michael Heine. All rights reserved.
 * Proprietary software. See LICENSE.md for the End User License Agreement.
 */

module.exports = {
  packagerConfig: {
    asar: true,
    executableName: 'bookmark-news-viewer',
    icon: './assets/icons/app'
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'bookmark_news_viewer',
        setupExe: 'BookmarkNewsViewerSetup.exe',
        setupIcon: './assets/icons/app.ico'
      }
    },
    {
      name: '@reforged/maker-appimage',
      config: {
        options: {
          icon: './assets/icons/app.png',
          categories: ['Utility', 'Network']
        }
      }
    },
    {
      name: '@electron-forge/maker-deb',
      config: {
        options: {
          icon: './assets/icons/app.png',
          productName: 'Bookmark News Viewer',
          categories: ['Utility', 'Network']
        }
      }
    },
    {
      name: '@electron-forge/maker-rpm',
      config: {
        options: {
          icon: './assets/icons/app.png',
          productName: 'Bookmark News Viewer',
          categories: ['Utility', 'Network']
        }
      }
    },
    {
      name: '@electron-forge/maker-dmg',
      config: {
        icon: './assets/icons/app.icns',
        overwrite: true
      }
    }
  ]
};