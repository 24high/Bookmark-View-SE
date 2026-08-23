'use strict';
// The public licensing API. Identical in shape across every client library.
//
// Network failure never yields Invalid. An unreachable activation service means
// the cached token keeps the product running through its grace period; a
// customer must never see an outage on our side as an accusation of piracy.

const crypto = require('crypto');
const http = require('http');
const https = require('https');
const { URL } = require('url');

const codec = require('./codec');
const storage = require('./storage');
const { fingerprint } = require('./fingerprint');
const { TrialStore, TRIAL_DAYS } = require('./trial');

const TOKEN_VALIDITY_DAYS = 30;
const GRACE_PERIOD_DAYS = 14;
const TOKEN_BODY_LEN = 47;
const CHALLENGE_BODY_LEN = 51;

/** Flip to false per product to let an expired trial keep running. */
let DEMO_HARD_STOP = true;

const State = Object.freeze({
  LICENSED: 'licensed',
  TRIAL: 'trial',
  TRIAL_EXPIRED: 'trial_expired',
  INVALID: 'invalid',
});

function status(state, extra = {}) {
  const s = {
    state,
    daysLeft: 0,
    reason: null,
    licenseeEmail: null,
    inGrace: false,
    ...extra,
  };
  s.mayRun = state === State.LICENSED || state === State.TRIAL || !DEMO_HARD_STOP;
  return s;
}

class LicenseClient {
  /**
   * @param {{productId:string, productCode:number, publicKey:Buffer,
   *          tokenPublicKey?:Buffer, trialSecret:Buffer|string,
   *          serviceUrl?:string, timeoutMs?:number}} config
   */
  constructor(config) {
    this.cfg = { serviceUrl: '', timeoutMs: 5000, ...config };
    this.trial = new TrialStore(config.productId, config.trialSecret);
  }

  /** Resolve the current entitlement. Call early, before heavy init. */
  async check() {
    const key = this.storedKey();
    if (key) {
      const result = codec.verifyKey(key, this.cfg.publicKey, this.cfg.productCode);
      if (!result.valid) return status(State.INVALID, { reason: result.reason });

      const email = result.payload.licenseeEmail;
      const licensed = (inGrace) =>
        status(State.LICENSED, { licenseeEmail: email, inGrace });

      // No service configured: the signature is the whole story.
      if (!this.cfg.serviceUrl) return licensed(false);

      const tokenState = this.tokenState();
      if (tokenState === 'valid') { this.clearUnconfirmed(); return licensed(false); }
      if (tokenState === 'grace') return licensed(true);
      if (await this.revalidate()) { this.clearUnconfirmed(); return licensed(false); }

      // Service unreachable. The key is cryptographically valid, so the
      // customer keeps working through the grace period.
      if (this.unconfirmedDays() <= GRACE_PERIOD_DAYS) return licensed(true);
      return status(State.INVALID, { reason: codec.REASONS.ACTIVATION_EXPIRED });
    }

    const info = this.trial.evaluate();
    if (info.active) return status(State.TRIAL, { daysLeft: info.daysLeft });
    return status(State.TRIAL_EXPIRED, { reason: info.expiredReason });
  }

  /** Verify locally, then claim a slot and cache the token. */
  async activate(key, email) {
    const result = codec.verifyKey(key, this.cfg.publicKey, this.cfg.productCode, email);
    if (!result.valid) return false;
    if (!this.cfg.serviceUrl) { this.storeKey(key); return true; }

    let response;
    try {
      response = await this.post('/activate', {
        key: key.replace(/-/g, ''),
        email,
        fingerprint: fingerprint(),
        product_code: this.cfg.productCode,
      });
    } catch (err) {
      // Cannot reach the service; accept locally and claim the slot later.
      this.storeKey(key);
      return true;
    }
    const token = response && response.token;
    if (!token || !this.verifyToken(token, codec.DOMAIN_TOKEN)) return false;
    this.storeKey(key);
    storage.writeText(storage.tokenPath(this.cfg.productId), token);
    return true;
  }

  /** The string the user sends us when the machine has no network. */
  offlineChallenge(key, email) {
    const result = codec.verifyKey(key, this.cfg.publicKey, this.cfg.productCode, email);
    if (!result.valid) throw new Error(result.reason);

    const body = Buffer.alloc(CHALLENGE_BODY_LEN);
    body[0] = 1;
    body.writeUInt16BE(this.cfg.productCode, 1);
    Buffer.from(fingerprint(), 'hex').copy(body, 3);
    codec.emailTag(email).copy(body, 35);
    body.writeBigUInt64BE(result.payload.licenseId, 43);

    const crc = crypto.createHash('sha256')
      .update(Buffer.concat([codec.DOMAIN_CHALLENGE, body]))
      .digest().subarray(0, 2);

    this.storeKey(key);
    return codec.group(codec.b32Encode(Buffer.concat([body, crc])));
  }

  /** Accept the token the vendor mailed back for this machine. */
  offlineActivate(response) {
    if (!this.verifyToken(response, codec.DOMAIN_OFFLINE)) return false;
    return storage.writeText(storage.tokenPath(this.cfg.productId), response);
  }

  trialInfo() { return this.trial.evaluate(); }

  /** Release the slot so the user can move machines themselves. */
  async deactivate() {
    if (!this.cfg.serviceUrl) return false;
    const key = this.storedKey();
    if (!key) return false;
    try {
      await this.post('/deactivate', {
        key: key.replace(/-/g, ''),
        fingerprint: fingerprint(),
        product_code: this.cfg.productCode,
      });
    } catch (err) {
      return false;
    }
    storage.remove(storage.tokenPath(this.cfg.productId));
    storage.remove(storage.licensePath(this.cfg.productId));
    return true;
  }

  // --- internals ---------------------------------------------------------

  storedKey() {
    const raw = storage.readText(storage.licensePath(this.cfg.productId));
    if (!raw) return null;
    const text = raw.trim();
    if (!text.startsWith('{')) return text;
    try {
      const key = JSON.parse(text).key;
      return typeof key === 'string' && key ? key : null;
    } catch (err) { return null; }
  }

  storeKey(key) {
    storage.writeText(storage.licensePath(this.cfg.productId), key);
  }

  verifyToken(token, domain) {
    const blob = codec.b32Decode(token);
    if (!blob || blob.length !== TOKEN_BODY_LEN + 64) return false;
    const body = blob.subarray(0, TOKEN_BODY_LEN);
    const sig = blob.subarray(TOKEN_BODY_LEN);
    if (body[0] !== 1) return false;

    // Activation tokens are signed by the server's token key, offline
    // responses by the vendor's licence key.
    const publicKey = domain === codec.DOMAIN_TOKEN
      ? (this.cfg.tokenPublicKey || this.cfg.publicKey)
      : this.cfg.publicKey;

    if (!codec.ed25519Verify(publicKey, sig, Buffer.concat([domain, body]))) return false;
    if (body.readUInt16BE(9) !== this.cfg.productCode) return false;
    return body.subarray(15, 47).toString('hex') === fingerprint();
  }

  tokenState() {
    const raw = storage.readText(storage.tokenPath(this.cfg.productId));
    if (!raw) return 'lapsed';
    const token = raw.trim();
    if (!this.verifyToken(token, codec.DOMAIN_TOKEN) &&
        !this.verifyToken(token, codec.DOMAIN_OFFLINE)) return 'lapsed';

    const body = codec.b32Decode(token).subarray(0, TOKEN_BODY_LEN);
    const validUntil = codec.EPOCH + body.readUInt16BE(13) * codec.DAY_MS;
    const today = Date.now();
    if (today <= validUntil + codec.DAY_MS) return 'valid';
    if (today <= validUntil + (GRACE_PERIOD_DAYS + 1) * codec.DAY_MS) return 'grace';
    return 'lapsed';
  }

  async revalidate() {
    const key = this.storedKey();
    if (!key || !this.cfg.serviceUrl) return false;
    let response;
    try {
      response = await this.post('/revalidate', {
        key: key.replace(/-/g, ''),
        fingerprint: fingerprint(),
        product_code: this.cfg.productCode,
      });
    } catch (err) { return false; }
    const token = response && response.token;
    if (!token || !this.verifyToken(token, codec.DOMAIN_TOKEN)) return false;
    return storage.writeText(storage.tokenPath(this.cfg.productId), token);
  }

  unconfirmedDays() {
    const p = storage.unconfirmedPath(this.cfg.productId);
    const raw = storage.readText(p);
    if (raw) {
      const started = new Date(raw.trim());
      if (!isNaN(started)) {
        return Math.max(0, Math.floor((Date.now() - started.getTime()) / codec.DAY_MS));
      }
    }
    storage.writeText(p, new Date().toISOString().slice(0, 10));
    return 0;
  }

  clearUnconfirmed() {
    storage.remove(storage.unconfirmedPath(this.cfg.productId));
  }

  /** Rejects only on transport failure; a 4xx is a real answer. */
  post(path, body) {
    return new Promise((resolve, reject) => {
      let url;
      try { url = new URL(this.cfg.serviceUrl.replace(/\/$/, '') + path); }
      catch (err) { return reject(err); }

      const payload = Buffer.from(JSON.stringify(body), 'utf8');
      const transport = url.protocol === 'https:' ? https : http;
      const req = transport.request(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': payload.length,
        },
        timeout: this.cfg.timeoutMs,
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
          catch (err) { resolve({}); }
        });
      });
      req.on('timeout', () => { req.destroy(new Error('timeout')); });
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  }
}

module.exports = {
  LicenseClient, State, TRIAL_DAYS, TOKEN_VALIDITY_DAYS, GRACE_PERIOD_DAYS,
  get DEMO_HARD_STOP() { return DEMO_HARD_STOP; },
  set DEMO_HARD_STOP(v) { DEMO_HARD_STOP = v; },
};
