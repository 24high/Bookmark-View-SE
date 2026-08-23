'use strict';
// Console licensing flow, for CLI, headless and server programs.
//
// The same decisions as the graphical dialog, printed instead of shown.
// Mirrors clients/python/licensing/console.py, including its wording.

const strings = require('./strings');
const codec = require('./codec');
const { State } = require('./client');

/**
 * Pull the licensing flags out of argv.
 *
 * Returns { options, remaining }. Unknown arguments are left alone so the host
 * program still sees exactly what it expects.
 */
function extractFlags(argv) {
  const options = {};
  const remaining = [];
  const args = Array.from(argv);
  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg === '--activate' || arg === '--email' || arg === '--offline-activate') {
      if (i + 1 >= args.length) throw new Error(`error: ${arg} needs a value`);
      options[arg.replace(/^--/, '').replace(/-/g, '_')] = args[i + 1];
      i += 2;
      continue;
    }
    if (arg === '--offline-challenge') { options.offline_challenge = true; i += 1; continue; }
    if (arg === '--deactivate') { options.deactivate = true; i += 1; continue; }
    if (arg === '--licence-status' || arg === '--license-status') {
      options.status = true; i += 1; continue;
    }
    remaining.push(arg);
    i += 1;
  }
  return { options, remaining };
}

function helpText() {
  return (
    'Licensing options:\n' +
    '  --activate KEY --email ADDR   activate this machine\n' +
    '  --offline-challenge           print the code for offline activation\n' +
    '                                (needs --activate and --email)\n' +
    '  --offline-activate RESPONSE   apply the response you were sent\n' +
    '  --deactivate                  release this machine\'s activation slot\n' +
    '  --license-status              print the current licence state\n'
  );
}

/** Act on the licensing flags. Resolves to an exit code, or null to carry on. */
async function handleFlags(client, productName, options, { supportEmail, out } = {}) {
  const say = (line) => (out ? out(line) : process.stdout.write(`${line}\n`));

  if (options.status) {
    const status = await client.check();
    if (status.state === State.LICENSED) {
      say(`licensed${status.inGrace ? ' (not confirmed with the server recently)' : ''}`);
    } else if (status.state === State.TRIAL) {
      say(`trial, ${status.daysLeft} day(s) left`);
    } else if (status.state === State.TRIAL_EXPIRED) {
      say(`trial expired (${status.reason})`);
    } else {
      say(`not licensed (${status.reason})`);
    }
    return 0;
  }

  if (options.deactivate) {
    if (await client.deactivate()) {
      say("This machine's activation slot has been released.");
      return 0;
    }
    say('Could not release the slot. Is the machine online and activated?');
    return 1;
  }

  if (options.offline_activate) {
    if (client.offlineActivate(options.offline_activate)) {
      say(strings.render(strings.ACTIVATION_OK, productName));
      return 0;
    }
    say(strings.failure('bad_signature', productName));
    return 1;
  }

  const key = options.activate;
  const email = options.email;

  if (options.offline_challenge) {
    if (!key || !email) { say(strings.OFFLINE_NEED_KEY); return 2; }
    let challenge;
    try {
      challenge = client.offlineChallenge(key, email);
    } catch (err) {
      say(strings.failure(err.message, productName));
      return 1;
    }
    say(strings.render(strings.OFFLINE_BODY, productName, { support: supportEmail }));
    say(`\n${challenge}\n`);
    return 0;
  }

  if (key || email) {
    if (!(key && email)) {
      say('error: --activate and --email must be used together');
      return 2;
    }
    if (await client.activate(key, email)) {
      say(strings.render(strings.ACTIVATION_OK, productName));
      return 0;
    }
    const result = codec.verifyKey(key, client.cfg.publicKey, client.cfg.productCode, email);
    say(strings.failure(result.valid ? 'no_slots' : result.reason, productName));
    return 1;
  }

  return null;
}

/**
 * The startup check. Resolves to an exit code when the program must stop.
 * Call this as early as possible, before any heavy initialisation.
 */
async function gate(client, productName, {
  productUrl, repositoryUrl, supportEmail, quiet = false, out,
} = {}) {
  const say = (line) => (out ? out(line) : process.stderr.write(`${line}\n`));
  const status = await client.check();

  if (status.state === State.LICENSED) {
    if (status.inGrace && !quiet) say(strings.render(strings.GRACE_NOTICE, productName));
    return null;
  }

  if (status.state === State.TRIAL) {
    if (!quiet) say(`${productName}: ${strings.trialHint(status.daysLeft, productName)}`);
    return null;
  }

  // Trial expired or the licence is not usable: the hard stop.
  say('');
  say(strings.render(strings.EXPIRED_HEADLINE, productName));
  say('');
  if (status.reason && status.reason !== 'elapsed') {
    say(strings.failure(status.reason, productName));
    say('');
  }
  say(strings.render(strings.EXPIRED_BODY, productName));
  say('');
  say(`  Buy a licence:  ${productUrl}`);
  say(`  Source code:    ${repositoryUrl}`);
  say(`  Support:        ${supportEmail}`);
  say('');
  say(helpText());
  return 1;
}

module.exports = { extractFlags, handleFlags, gate, helpText };
