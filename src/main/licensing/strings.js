'use strict';
// User-facing licensing text.
//
// One definition for every product. Only the product name varies; call
// render() with it. Keeping these here rather than per application is what
// makes twenty programs say the same thing in the same words.
//
// Must stay word-for-word identical to clients/python/licensing/strings.py.

const { TRIAL_DAYS } = require('./trial');

const S = {
  TITLE: 'Activate {product}',

  TRIAL_HINT: '{days} of {total} trial days left',
  TRIAL_HINT_LAST_DAY: 'Last day of your free trial',

  EXPIRED_HEADLINE: 'Your {total}-day free trial of {product} has ended',
  EXPIRED_BODY:
    'Enter the licence key you received by email to continue using {product}. ' +
    'The key is bound to the address you bought it with, so please use that ' +
    'same address here.',

  FIELD_EMAIL: 'Email address',
  FIELD_KEY: 'Licence key',
  FIELD_KEY_HINT: 'Paste the key. Upper and lower case and the dashes do not matter.',

  BUTTON_ACTIVATE: 'Activate',
  BUTTON_EXIT: 'Exit',
  BUTTON_BUY: 'Buy a licence',
  BUTTON_REPO: 'Source on GitHub',
  BUTTON_OFFLINE: 'Offline activation',

  ACTIVATION_OK: 'Thank you. {product} is now activated.',
  ACTIVATION_WORKING: 'Checking…',

  OFFLINE_TITLE: 'Offline activation',
  OFFLINE_BODY:
    'If this machine has no internet access, send the code below to {support} ' +
    'together with your email address. You will receive a response code to ' +
    'paste back here.',
  OFFLINE_FIELD_CHALLENGE: 'Send this code',
  OFFLINE_FIELD_RESPONSE: 'Paste the response here',
  OFFLINE_NEED_KEY: 'Enter your email address and licence key first.',

  GRACE_NOTICE:
    '{product} could not reach the licence server recently. It keeps working ' +
    'normally; this is only a note.',
};

// Keyed by the reason codes the verifier returns, so every product explains a
// failure the same way.
const FAILURE = {
  malformed: 'That does not look like a licence key. Please check what you pasted.',
  bad_checksum: 'The key contains a typo. Please check it and try again.',
  unsupported_version: 'This key needs a newer version of {product}.',
  bad_signature: 'This key is not valid.',
  wrong_product: 'That key is for a different product.',
  wrong_email: 'That key was not issued to this email address.',
  expired: 'This licence has expired.',
  activation_expired:
    'The licence could not be confirmed for some time. Please connect to ' +
    'the internet once, or use offline activation.',
  no_slots:
    'All machines allowed by this licence are already in use. Deactivate ' +
    'another machine first, or contact support to reset it.',
  clock_rollback: 'The system clock was set back, so the trial is treated as finished.',
  tampered: 'The trial record could not be read.',
  elapsed: 'The trial period is over.',
  unknown: 'Activation failed. Please try again, or contact support.',
};

/** Fill in the product name and any other placeholders. */
function render(text, product, extra = {}) {
  const values = { product, total: TRIAL_DAYS, ...extra };
  return String(text).replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match);
}

/** The discreet countdown line, or null when the trial is not running. */
function trialHint(daysLeft, product) {
  if (daysLeft === null || daysLeft === undefined) return null;
  return daysLeft <= 1
    ? S.TRIAL_HINT_LAST_DAY
    : render(S.TRIAL_HINT, product, { days: daysLeft });
}

/** Map a verifier reason code to the sentence a user should see. */
function failure(reason, product) {
  return render(FAILURE[reason] || FAILURE.unknown, product);
}

module.exports = { ...S, FAILURE, render, failure, trialHint };
