'use strict';
// LK1 decoding and verification. See spec/LICENSE-FORMAT.md.
// Node's built-in crypto has Ed25519 since v12, so there is no dependency here.

const crypto = require('crypto');

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SEPARATORS = '-  \t\r\n';

const DECODE = (() => {
  const t = Object.create(null);
  for (let i = 0; i < ALPHABET.length; i++) {
    t[ALPHABET[i]] = i;
    t[ALPHABET[i].toLowerCase()] = i;
  }
  t['O'] = 0; t['o'] = 0;
  t['I'] = 1; t['i'] = 1;
  t['L'] = 1; t['l'] = 1;
  return t;
})();

const EPOCH = Date.UTC(2020, 0, 1);
const DAY_MS = 86400000;

const FORMAT_VERSION = 1;
const HEADER_LEN = 24;
const SIG_LEN = 64;
const CHECKSUM_LEN = 2;
const EMAIL_TAG_LEN = 8;
const PERPETUAL = 0xffff;

const DOMAIN_LICENSE = Buffer.from('LK1-license-v1', 'ascii');
const DOMAIN_TOKEN = Buffer.from('LK1-token-v1', 'ascii');
const DOMAIN_OFFLINE = Buffer.from('LK1-offline-v1', 'ascii');
const DOMAIN_CHALLENGE = Buffer.from('LK1-challenge', 'ascii');
const DOMAIN_CHECKSUM = Buffer.from('LK1-checksum', 'ascii');
const DOMAIN_EMAIL = Buffer.from('LK1|email|', 'ascii');

const BIT_EXPIRY = 0x01, BIT_EMAIL = 0x02, BIT_NAME = 0x04, BITS_RESERVED = 0xf8;

const REASONS = {
  MALFORMED: 'malformed',
  BAD_CHECKSUM: 'bad_checksum',
  UNSUPPORTED_VERSION: 'unsupported_version',
  BAD_SIGNATURE: 'bad_signature',
  WRONG_PRODUCT: 'wrong_product',
  WRONG_EMAIL: 'wrong_email',
  EXPIRED: 'expired',
  ACTIVATION_EXPIRED: 'activation_expired',
};

function b32Encode(buf) {
  if (!buf || buf.length === 0) return '';
  let out = '', acc = 0, bits = 0;
  for (const byte of buf) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(acc >>> bits) & 0x1f];
    }
  }
  if (bits > 0) out += ALPHABET[(acc << (5 - bits)) & 0x1f];
  return out;
}

/** Returns null when the string is not valid Crockford Base32. */
function b32Decode(text) {
  if (typeof text !== 'string') return null;
  const out = [];
  let acc = 0, bits = 0;
  for (const ch of text) {
    if (SEPARATORS.includes(ch)) continue;
    if (ch === 'U' || ch === 'u') return null;
    const val = DECODE[ch];
    if (val === undefined) return null;
    acc = (acc << 5) | val;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >>> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

function group(text, size = 5) {
  const parts = [];
  for (let i = 0; i < text.length; i += size) parts.push(text.slice(i, i + size));
  return parts.join('-');
}

/** ASCII-only lowercasing. Locale-aware folding would differ between runtimes. */
function normalizeEmail(email) {
  const trimmed = String(email == null ? '' : email).trim();
  let out = '';
  for (const c of trimmed) {
    const code = c.charCodeAt(0);
    out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : c;
  }
  return Buffer.from(out, 'utf8');
}

function emailTag(email) {
  return crypto.createHash('sha256')
    .update(Buffer.concat([DOMAIN_EMAIL, normalizeEmail(email)]))
    .digest().subarray(0, EMAIL_TAG_LEN);
}

function checksum(payload, signature) {
  return crypto.createHash('sha256')
    .update(Buffer.concat([DOMAIN_CHECKSUM, payload, signature]))
    .digest().subarray(0, CHECKSUM_LEN);
}

function fixedTimeEquals(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function ed25519Verify(publicKeyRaw, signature, message) {
  try {
    const key = crypto.createPublicKey({
      key: Buffer.concat([
        Buffer.from('302a300506032b6570032100', 'hex'), // SPKI prefix for Ed25519
        Buffer.from(publicKeyRaw),
      ]),
      format: 'der',
      type: 'spki',
    });
    return crypto.verify(null, message, key, signature);
  } catch (err) {
    return false;
  }
}

function decodePayload(data) {
  if (data.length < HEADER_LEN) return { error: REASONS.MALFORMED };
  if (data[0] !== FORMAT_VERSION) return { error: REASONS.UNSUPPORTED_VERSION };
  const fields = data[1];
  if (fields & BITS_RESERVED) return { error: REASONS.MALFORMED };

  const payload = {
    edition: data[2],
    productCode: data.readUInt16BE(3),
    licenseId: data.readBigUInt64BE(5),
    issuedOn: new Date(EPOCH + data.readUInt16BE(13) * DAY_MS),
    slots: data[15],
    emailTag: data.subarray(16, 24),
    expiresOn: null,
    licenseeEmail: null,
    licenseeName: null,
  };

  let pos = HEADER_LEN;
  if (fields & BIT_EXPIRY) {
    if (data.length < pos + 2) return { error: REASONS.MALFORMED };
    const raw = data.readUInt16BE(pos);
    pos += 2;
    if (raw !== PERPETUAL) payload.expiresOn = new Date(EPOCH + raw * DAY_MS);
  }

  const readString = () => {
    if (data.length < pos + 1) return undefined;
    const n = data[pos];
    pos += 1;
    if (n === 0 || data.length < pos + n) return undefined;
    const value = data.subarray(pos, pos + n).toString('utf8');
    pos += n;
    return value;
  };

  if (fields & BIT_EMAIL) {
    const value = readString();
    if (value === undefined) return { error: REASONS.MALFORMED };
    payload.licenseeEmail = value;
  }
  if (fields & BIT_NAME) {
    const value = readString();
    if (value === undefined) return { error: REASONS.MALFORMED };
    payload.licenseeName = value;
  }
  if (pos !== data.length) return { error: REASONS.MALFORMED };
  return { payload };
}

/** Eight ordered checks, per spec §6. */
function verifyKey(key, publicKey, productCode, email = null, today = null) {
  const blob = b32Decode(key);
  if (!blob) return { valid: false, reason: REASONS.MALFORMED };
  if (blob.length < HEADER_LEN + SIG_LEN + CHECKSUM_LEN) {
    return { valid: false, reason: REASONS.MALFORMED };
  }

  const rawLen = blob.length - SIG_LEN - CHECKSUM_LEN;
  const raw = blob.subarray(0, rawLen);
  const signature = blob.subarray(rawLen, rawLen + SIG_LEN);
  const given = blob.subarray(rawLen + SIG_LEN);

  if (!fixedTimeEquals(given, checksum(raw, signature))) {
    return { valid: false, reason: REASONS.BAD_CHECKSUM };
  }

  const decoded = decodePayload(raw);
  if (decoded.error) return { valid: false, reason: decoded.error };
  const payload = decoded.payload;

  if (!ed25519Verify(publicKey, signature, Buffer.concat([DOMAIN_LICENSE, raw]))) {
    return { valid: false, reason: REASONS.BAD_SIGNATURE, payload };
  }
  if (payload.productCode !== productCode) {
    return { valid: false, reason: REASONS.WRONG_PRODUCT, payload };
  }
  if (email !== null && !fixedTimeEquals(payload.emailTag, emailTag(email))) {
    return { valid: false, reason: REASONS.WRONG_EMAIL, payload };
  }
  const now = today ? new Date(today) : new Date();
  if (payload.expiresOn && now.getTime() > payload.expiresOn.getTime() + DAY_MS - 1) {
    return { valid: false, reason: REASONS.EXPIRED, payload };
  }
  return { valid: true, reason: null, payload };
}

module.exports = {
  ALPHABET, REASONS, EPOCH, DAY_MS,
  HEADER_LEN, SIG_LEN, CHECKSUM_LEN, EMAIL_TAG_LEN,
  DOMAIN_LICENSE, DOMAIN_TOKEN, DOMAIN_OFFLINE, DOMAIN_CHALLENGE, DOMAIN_EMAIL,
  b32Encode, b32Decode, group, normalizeEmail, emailTag, checksum,
  fixedTimeEquals, ed25519Verify, decodePayload, verifyKey,
};
