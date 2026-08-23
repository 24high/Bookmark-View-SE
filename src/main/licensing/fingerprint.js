'use strict';
// Only the SHA-256 hash ever leaves the machine.

const crypto = require('crypto');
const os = require('os');

let cached = null;

function fingerprint() {
  if (cached) return cached;
  const cpu = (os.cpus()[0] || {}).model || '';
  const signals = [os.platform(), os.arch(), os.hostname(), cpu].join('|');
  cached = crypto.createHash('sha256').update(signals).digest('hex');
  return cached;
}

module.exports = { fingerprint };
