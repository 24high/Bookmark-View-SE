'use strict';
module.exports = {
  ...require('./client'),
  ...require('./codec'),
  storage: require('./storage'),
  fingerprint: require('./fingerprint').fingerprint,
  strings: require('./strings'),
  cli: require('./console'),
  // Loaded lazily: only Electron products can require('electron').
  get electron() { return require('./electron'); },
};
