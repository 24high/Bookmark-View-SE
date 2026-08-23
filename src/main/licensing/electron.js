'use strict';
// Electron front end for the licensing gate.
//
// Same decisions and same words as console.js, shown in a window instead of
// printed. Products call gate() once, as early as possible in whenReady().

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PRELOAD_SOURCE = require('./electron/preload-source');
const REGISTRATION_HTML = require('./electron/registration-html');
const strings = require('./strings');
const codec = require('./codec');
const { State } = require('./client');

/**
 * Show the registration window and resolve once the user has either activated
 * or given up.
 *
 * The window asks not to be closable, so on Windows and macOS the two ways out
 * are "Activate" and "Exit". Electron does not implement `closable` on Linux,
 * so the title-bar button stays: closing the window there is treated exactly
 * like pressing "Exit", which is the honest fallback. Either way the product
 * never starts without an answer.
 *
 * Resolves true when a licence was accepted.
 */
/**
 * Materialise the preload script and return its path.
 *
 * A preload has to be a real file, and the bundled builds have no file to
 * point at. It is written under userData rather than the system temp
 * directory on purpose: a preload runs with Node integration, and a
 * world-writable location would let a local attacker swap it out between the
 * write and the load.
 */
function preloadPath(app) {
  const digest = crypto.createHash('sha256').update(PRELOAD_SOURCE).digest('hex').slice(0, 16);
  const file = path.join(app.getPath('userData'), `licensekit-preload-${digest}.js`);
  try {
    if (fs.readFileSync(file, 'utf8') === PRELOAD_SOURCE) return file;
  } catch (err) {
    // Not written yet, or unreadable: fall through and write it.
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, PRELOAD_SOURCE, { encoding: 'utf8', mode: 0o600 });
  return file;
}

function showRegistration(client, {
  productName, productUrl, repositoryUrl, supportEmail, reason = null,
  parent = null, electron = null,
} = {}) {
  const { app, BrowserWindow, ipcMain, shell } = electron || require('electron');

  return new Promise((resolve) => {
    const window_ = new BrowserWindow({
      width: 560,
      height: 620,
      parent: parent || undefined,
      modal: Boolean(parent),
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      closable: false,
      title: strings.render(strings.TITLE, productName),
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        preload: preloadPath(app),
      },
    });

    window_.setMenuBarVisibility(false);
    window_.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window_.webContents.on('will-navigate', (event) => event.preventDefault());

    let activated = false;
    let settled = false;

    const channels = [
      'licensekit:context', 'licensekit:activate', 'licensekit:offline-challenge',
      'licensekit:offline-activate', 'licensekit:open', 'licensekit:exit',
      'licensekit:done',
    ];
    const teardown = () => {
      for (const channel of channels) ipcMain.removeHandler(channel);
    };

    const destroy = () => {
      if (window_.isDestroyed()) return;
      window_.setClosable(true);
      window_.destroy();
    };

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      activated = ok;
      teardown();

      if (ok) {
        // Careful: this is the only window in existence at this point. Most
        // Electron apps quit on `window-all-closed`, so destroying it here
        // would kill the app in the gap before the product opens its own
        // window -- turning a successful activation into an immediate exit.
        // Hide it now, and drop it once the product's window is up.
        window_.hide();
        app.once('browser-window-created', () => setImmediate(destroy));
        const backstop = setTimeout(destroy, 30000);
        if (typeof backstop.unref === 'function') backstop.unref();
      } else {
        destroy();
      }
      resolve(ok);
    };

    ipcMain.handle('licensekit:context', () => ({
      title: strings.render(strings.TITLE, productName),
      headline: strings.render(strings.EXPIRED_HEADLINE, productName),
      body: strings.render(strings.EXPIRED_BODY, productName),
      fieldEmail: strings.FIELD_EMAIL,
      fieldKey: strings.FIELD_KEY,
      fieldKeyHint: strings.FIELD_KEY_HINT,
      buttonActivate: strings.BUTTON_ACTIVATE,
      buttonExit: strings.BUTTON_EXIT,
      buttonBuy: strings.BUTTON_BUY,
      buttonRepo: strings.BUTTON_REPO,
      buttonOffline: strings.BUTTON_OFFLINE,
      working: strings.ACTIVATION_WORKING,
      needKey: strings.OFFLINE_NEED_KEY,
      offlineTitle: strings.OFFLINE_TITLE,
      offlineBody: strings.render(strings.OFFLINE_BODY, productName, { support: supportEmail }),
      offlineFieldChallenge: strings.OFFLINE_FIELD_CHALLENGE,
      offlineFieldResponse: strings.OFFLINE_FIELD_RESPONSE,
      reason: reason ? strings.failure(reason, productName) : null,
    }));

    ipcMain.handle('licensekit:activate', async (_event, { email, key }) => {
      let ok = false;
      try {
        ok = await client.activate(key, email);
      } catch (err) {
        ok = false;
      }
      if (ok) {
        return { ok: true, message: strings.render(strings.ACTIVATION_OK, productName) };
      }
      // Distinguish a bad key from a good key the server would not activate.
      const result = codec.verifyKey(key, client.cfg.publicKey, client.cfg.productCode, email);
      return {
        ok: false,
        message: strings.failure(result.valid ? 'no_slots' : result.reason, productName),
      };
    });

    ipcMain.handle('licensekit:offline-challenge', (_event, { email, key }) => {
      try {
        return { ok: true, challenge: client.offlineChallenge(key, email) };
      } catch (err) {
        return { ok: false, message: strings.failure(err.message, productName) };
      }
    });

    ipcMain.handle('licensekit:offline-activate', (_event, { response }) => {
      const ok = client.offlineActivate(response);
      return {
        ok,
        message: ok
          ? strings.render(strings.ACTIVATION_OK, productName)
          : strings.failure('bad_signature', productName),
      };
    });

    ipcMain.handle('licensekit:open', (_event, what) => {
      const url = what === 'repo' ? repositoryUrl : productUrl;
      if (/^https?:\/\//i.test(url || '')) shell.openExternal(url);
    });

    ipcMain.handle('licensekit:exit', () => finish(false));
    ipcMain.handle('licensekit:done', () => finish(true));

    // A destroyed window with nothing settled means the user closed it, or the
    // process is going down. Either way: no licence.
    window_.on('closed', () => { if (!settled) finish(false); });
    app.once('before-quit', () => finish(activated));

    window_.once('ready-to-show', () => window_.show());
    // Inlined rather than loaded from disk: two of the three Electron build
    // systems in the estate bundle the main process, and a bundled __dirname
    // does not point at the markup any more.
    window_.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(REGISTRATION_HTML));
  });
}

/**
 * The startup check. Resolves { mayRun, status, hint }.
 *
 * `hint` is the discreet "N days left" line for products with somewhere to put
 * it; it is null when there is nothing to say. When the trial has run out this
 * shows the registration window, and a successful activation lets the product
 * carry on without a restart.
 */
async function gate(client, opts = {}) {
  const { productName } = opts;
  let status = await client.check();

  if (status.state === State.LICENSED) {
    return {
      mayRun: true,
      status,
      hint: status.inGrace ? strings.render(strings.GRACE_NOTICE, productName) : null,
    };
  }

  if (status.state === State.TRIAL) {
    return { mayRun: true, status, hint: strings.trialHint(status.daysLeft, productName) };
  }

  if (status.mayRun) {
    // DEMO_HARD_STOP is off for this product: note it and carry on.
    return { mayRun: true, status, hint: null };
  }

  const activated = await showRegistration(client, { ...opts, reason: status.reason });
  if (!activated) return { mayRun: false, status, hint: null };

  status = await client.check();
  return { mayRun: status.mayRun, status, hint: null };
}

module.exports = { gate, showRegistration };
