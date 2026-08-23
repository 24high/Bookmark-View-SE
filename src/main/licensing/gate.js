'use strict';
// The startup gate. Generic: everything product-specific comes from config.js.
//
// Electron products call licensingGate() inside app.whenReady(), before any
// window is created. Plain Node products call it too and get the console flow.

const cli = require('./console');
const strings = require('./strings');
const config = require('./config');
const { LicenseClient, State } = require('./client');

let client = null;

function getClient() {
  if (client === null) client = new LicenseClient(config.clientConfig());
  return client;
}

function options() {
  return {
    productUrl: config.PRODUCT_URL,
    repositoryUrl: config.REPOSITORY_URL,
    supportEmail: config.SUPPORT_EMAIL,
  };
}

/** True when we are inside Electron and can actually put a window on screen. */
function guiPossible() {
  if (!process.versions.electron) return false;
  if (process.platform !== 'win32' && process.platform !== 'darwin' &&
      !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false;
  try {
    return require('electron').app !== undefined;
  } catch (err) {
    return false;
  }
}

/**
 * Consume the licensing flags. Resolves { code, remaining }.
 *
 * `code` is an exit code when the program must stop after answering the flag,
 * and null when there was no licensing flag and startup should continue.
 */
async function handleLicensingFlags(argv) {
  let parsed;
  try {
    parsed = cli.extractFlags(argv);
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    return { code: 2, remaining: Array.from(argv) };
  }
  if (Object.keys(parsed.options).length === 0) return { code: null, remaining: parsed.remaining };

  const code = await cli.handleFlags(getClient(), config.PRODUCT_NAME, parsed.options, {
    ...options(), out: (line) => process.stdout.write(`${line}\n`),
  });
  return { code, remaining: parsed.remaining };
}

/**
 * The startup check. Resolves { mayRun, hint, status }.
 *
 * `hint` is the discreet "N days left" line, or null when there is nothing to
 * say. Show it wherever the product has room; there is no obligation to.
 *
 * Call this as early as possible, before opening databases or windows.
 */
async function licensingGate({ allowGui = true, parent = null } = {}) {
  const active = getClient();

  if (allowGui && guiPossible()) {
    const { gate } = require('./electron');
    const result = await gate(active, {
      productName: config.PRODUCT_NAME, parent, ...options(),
    });
    if (!result.mayRun && !config.DEMO_HARD_STOP) return { ...result, mayRun: true };
    return result;
  }

  const code = await cli.gate(active, config.PRODUCT_NAME, options());
  const status = await active.check();
  const hint = status.state === State.TRIAL
    ? strings.trialHint(status.daysLeft, config.PRODUCT_NAME)
    : null;
  if (code === null) return { mayRun: true, hint, status };
  return { mayRun: !config.DEMO_HARD_STOP, hint: null, status };
}

module.exports = { getClient, handleLicensingFlags, licensingGate, State };
