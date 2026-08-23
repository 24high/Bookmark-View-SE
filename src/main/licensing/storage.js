'use strict';
// Where a product keeps its licence and trial state.
// Two locations for the trial record, so deleting the app folder is not a reset.

const fs = require('fs');
const os = require('os');
const path = require('path');

function configDir(productId) {
  let base;
  if (process.platform === 'win32') {
    base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  } else if (process.platform === 'darwin') {
    base = path.join(os.homedir(), 'Library', 'Application Support');
  } else {
    base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  }
  const dir = path.join(base, productId);
  tryMkdir(dir);
  return dir;
}

/**
 * The redundant trial location. Deliberately somewhere a user clearing "the
 * app's folder" will not think to look.
 */
function shadowPath(productId) {
  let dir;
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    dir = path.join(base, 'Microsoft', 'Windows', 'Caches');
  } else if (process.platform === 'darwin') {
    dir = path.join(os.homedir(), 'Library', 'Caches', 'com.apple.appstore.db');
  } else {
    dir = path.join(os.homedir(), '.cache', 'fontconfig');
  }
  tryMkdir(dir);
  return path.join(dir, `.${productId}.state`);
}

const licensePath = (id) => path.join(configDir(id), `${id}.lic`);
const tokenPath = (id) => path.join(configDir(id), 'activation.token');
const trialPath = (id) => path.join(configDir(id), 'trial.json');
const unconfirmedPath = (id) => path.join(configDir(id), 'unconfirmed.since');

function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch (err) { return null; }
}

function writeText(p, data) {
  try {
    tryMkdir(path.dirname(p));
    fs.writeFileSync(p, data, 'utf8');
    return true;
  } catch (err) { return false; }
}

function remove(p) {
  try { fs.unlinkSync(p); } catch (err) { /* best effort */ }
}

function tryMkdir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (err) { /* caller degrades */ }
}

module.exports = {
  configDir, shadowPath, licensePath, tokenPath, trialPath, unconfirmedPath,
  readText, writeText, remove,
};
