'use strict';
// Seven-day trial with a tamper-evident record. See spec §9.
//
// Threat model, stated honestly: the HMAC secret ships inside the package.
// Anyone willing to unpack the asar can forge a record. This defeats deleting
// a folder and winding the clock back, nothing more. It is not DRM.

const crypto = require('crypto');
const storage = require('./storage');
const { fingerprint } = require('./fingerprint');

const TRIAL_DAYS = 7;
const DOMAIN_TRIAL = 'LK1-trial-v1';
const DAY_MS = 86400000;

class TrialStore {
  constructor(productId, secret) {
    this.productId = productId;
    this.secret = secret;
  }

  mac(firstRun, lastSeen, fp) {
    const msg = [DOMAIN_TRIAL, this.productId, firstRun, lastSeen, fp].join('|');
    return crypto.createHmac('sha256', this.secret).update(msg, 'utf8').digest('hex');
  }

  load(text) {
    if (!text) return null;
    let rec;
    try { rec = JSON.parse(text); } catch (err) { return null; }
    const needed = ['first_run', 'last_seen', 'fingerprint', 'mac'];
    if (!needed.every((k) => typeof rec[k] === 'string')) return null;
    const expected = this.mac(rec.first_run, rec.last_seen, rec.fingerprint);
    // A record failing its MAC counts as expired, never as absent: otherwise
    // corrupting the file would grant a fresh trial.
    if (expected.length !== rec.mac.length ||
        !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(rec.mac))) {
      return { _tampered: true };
    }
    return rec;
  }

  evaluate() {
    const primary = this.load(storage.readText(storage.trialPath(this.productId)));
    const shadow = this.load(storage.readText(storage.shadowPath(this.productId)));

    if ((primary && primary._tampered) || (shadow && shadow._tampered)) {
      return { active: false, daysLeft: 0, firstRun: null, expiredReason: 'tampered' };
    }

    const now = new Date();
    const fp = fingerprint();
    const records = [primary, shadow].filter(Boolean);

    if (records.length === 0) {
      this.write(now, now, fp);
      return { active: true, daysLeft: TRIAL_DAYS, firstRun: now, expiredReason: null };
    }

    const firsts = records.map((r) => new Date(r.first_run)).filter((d) => !isNaN(d));
    const lasts = records.map((r) => new Date(r.last_seen)).filter((d) => !isNaN(d));
    if (firsts.length === 0) {
      return { active: false, daysLeft: 0, firstRun: null, expiredReason: 'tampered' };
    }

    const firstRun = new Date(Math.min(...firsts.map((d) => d.getTime())));
    const lastSeen = lasts.length
      ? new Date(Math.max(...lasts.map((d) => d.getTime())))
      : firstRun;

    // Clock rollback: the machine claims it is earlier than we last ran.
    if (now.getTime() < lastSeen.getTime() - 5 * 60 * 1000) {
      return { active: false, daysLeft: 0, firstRun, expiredReason: 'clock_rollback' };
    }

    this.write(firstRun, now > lastSeen ? now : lastSeen, fp);

    const elapsedDays = Math.floor((now.getTime() - firstRun.getTime()) / DAY_MS);
    if (elapsedDays >= TRIAL_DAYS) {
      return { active: false, daysLeft: 0, firstRun, expiredReason: 'elapsed' };
    }
    return {
      active: true,
      daysLeft: Math.max(1, TRIAL_DAYS - elapsedDays),
      firstRun,
      expiredReason: null,
    };
  }

  write(firstRun, lastSeen, fp) {
    const first = iso(firstRun);
    const last = iso(lastSeen);
    const blob = JSON.stringify({
      v: 1,
      product: this.productId,
      first_run: first,
      last_seen: last,
      fingerprint: fp,
      mac: this.mac(first, last, fp),
    });
    storage.writeText(storage.trialPath(this.productId), blob);
    storage.writeText(storage.shadowPath(this.productId), blob);
  }
}

function iso(d) {
  return new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

module.exports = { TrialStore, TRIAL_DAYS };
