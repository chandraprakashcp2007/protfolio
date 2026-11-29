'use strict';
const { hashPassword } = require('../lib/auth');
const pw = process.argv[2];
if (!pw || pw.length < 8) { console.error('Usage: npm run hash -- "your-password" (min 8 characters)'); process.exit(1); }
console.log(hashPassword(pw));
