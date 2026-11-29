#!/usr/bin/env node
/* Sets (or changes) the passcode for the private billing desk.
   Usage:  node tools/set-desk-passcode.js "your new passcode"
   Only a scrambled version of the passcode (a salted PBKDF2 hash) is written to assets/js/desk-config.js,
   never the passcode itself. Keep the passcode somewhere safe: there is no way to read it back. */
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const pass = (process.argv[2] || '').trim();
if (pass.length < 8) { console.error('Usage: node tools/set-desk-passcode.js "your new passcode"\nUse at least 8 characters (a longer random one is safer).'); process.exit(1); }
const salt = crypto.randomBytes(16), iter = 210000;
const hash = crypto.pbkdf2Sync(pass, salt, iter, 32, 'sha256').toString('hex');
const file = path.join(__dirname, '..', 'assets', 'js', 'desk-config.js');
fs.writeFileSync(file, `/* The passcode for the private billing desk, stored only as a scrambled hash.
   Change it with:  node tools/set-desk-passcode.js "new passcode"   (do not edit by hand) */
window.DESK = { salt: '${salt.toString('hex')}', iter: ${iter}, hash: '${hash}' };
`);
console.log('Passcode updated in assets/js/desk-config.js');
