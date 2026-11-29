'use strict';
const crypto = require('crypto');
const OPTS = { N: 16384, r: 8, p: 1 };
function hashPassword(pw, salt = crypto.randomBytes(16)) {
  const h = crypto.scryptSync(pw, salt, 64, OPTS);
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  const [t, s, h] = String(stored).split('$');
  if (t !== 'scrypt' || !s || !h) return false;
  const want = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(String(pw), Buffer.from(s, 'base64'), want.length, OPTS);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
module.exports = { hashPassword, verifyPassword };
