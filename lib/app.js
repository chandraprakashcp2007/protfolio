'use strict';
// Shared API handler used by server.js (local/Node host) and api/[...path].js (Vercel serverless).
const crypto = require('crypto');
const { hashPassword, verifyPassword } = require('./auth');
const makeStore = require('./store');

const FIELDS = { department: 120, headline: 160, intro: 5000, github: 300, linkedin: 300 };
const SESSION_MS = 8 * 3600 * 1000, WINDOW_MS = 15 * 60 * 1000, MAX_TRIES = 5;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const SEC = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY'
};

function createApp(env = process.env) {
  const SECRET = env.SESSION_SECRET || '';
  const PROD = env.NODE_ENV === 'production' || !!env.VERCEL;
  const TRUST = env.TRUST_PROXY === '1' || !!env.VERCEL;
  const configError = SECRET.length < 32 ? 'SESSION_SECRET is missing or shorter than 32 characters.' : '';
  let OWNER = env.OWNER_PASSWORD_HASH || (env.OWNER_PASSWORD ? hashPassword(env.OWNER_PASSWORD) : '');
  let store, storeError = '';
  try { store = makeStore(env); } catch (e) { storeError = e.message; }

  const sign = id => crypto.createHmac('sha256', SECRET).update(id).digest('base64url');
  const ipOf = req => (TRUST && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || (req.socket && req.socket.remoteAddress) || '?';
  const cookie = (v, age) => `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${PROD ? '; Secure' : ''}`;
  const send = (res, code, obj, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SEC, ...h }); res.end(JSON.stringify(obj)); };
  const sameOrigin = req => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } };

  async function body(req) {
    if (req.body !== undefined && req.body !== null) { const b = req.body; return typeof b === 'string' ? (b ? JSON.parse(b) : {}) : (Buffer.isBuffer(b) ? JSON.parse(b.toString() || '{}') : b); }
    return new Promise((ok, no) => { let d = '', n = 0; req.on('data', c => { n += c.length; if (n > 100000) { no(new Error('too large')); req.destroy(); } else d += c; }); req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { no(e); } }); req.on('error', no); });
  }
  async function session(req) {
    const m = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
    const [id, sig] = m[1].split('.'); if (!id || !sig) return null;
    const a = Buffer.from(sig), b = Buffer.from(sign(id)); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    if (store.stateless) {
      let p; try { p = JSON.parse(Buffer.from(id, 'base64url').toString()); } catch { return null; }
      if (!p || typeof p.csrf !== 'string' || typeof p.exp !== 'number') return null;
      return p.exp < Date.now() ? { expired: true } : { id, csrf: p.csrf, exp: p.exp };
    }
    const s = await store.getSession(sha(id)); if (!s) return { expired: true };
    if (s.exp < Date.now()) { await store.delSession(sha(id)).catch(() => {}); return { expired: true }; }
    return { id, ...s };
  }

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://x').pathname.replace(/\/+$/, '') || '/';
    try {
      if (url === '/api/health') {
        const out = { ok: true, runtime: 'node', storage: store ? store.kind : 'unconfigured', ownerPasswordConfigured: !!OWNER, sessionSecretConfigured: !configError, problems: [] };
        if (configError) out.problems.push(configError);
        if (storeError) out.problems.push(storeError);
        if (!OWNER) out.problems.push('No OWNER_PASSWORD_HASH / OWNER_PASSWORD set.');
        if (store) { try { await store.health(); out.storageReachable = true; } catch (e) { out.storageReachable = false; out.problems.push('Storage unreachable: ' + e.message); } }
        if (store && store.stateless) out.warnings = ['Sign-in works, but content cannot be saved until Supabase is configured (START_HERE.md step 3).'];
        out.ok = out.problems.length === 0; return send(res, out.ok ? 200 : 503, out);
      }
      if (configError || storeError) return send(res, 503, { error: 'Server is misconfigured. Check /api/health.', code: 'misconfigured' });
      if (url === '/api/content' && req.method === 'GET') return send(res, 200, await store.getContent());
      if (url === '/api/me' && req.method === 'GET') { const s = await session(req); return send(res, 200, s && s.csrf ? { authenticated: true, csrf: s.csrf } : { authenticated: false, expired: !!(s && s.expired) }); }
      if (!['POST', 'PUT'].includes(req.method) || !['/api/login', '/api/logout', '/api/content'].includes(url)) return send(res, 404, { error: 'Not found', code: 'not_found' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Request blocked (bad origin).', code: 'origin' });

      if (url === '/api/login') {
        if (!OWNER) return send(res, 503, { error: 'Owner password is not configured on the server.', code: 'no_owner' });
        const ip = ipOf(req), now = Date.now(); let a = await store.getAttempts(ip);
        if (!a || a.reset < now) a = { n: 0, reset: now + WINDOW_MS };
        if (a.n >= MAX_TRIES) return send(res, 429, { error: 'Too many attempts. Try again in a few minutes.', code: 'rate_limited' }, { 'Retry-After': Math.ceil((a.reset - now) / 1000) });
        let b; try { b = await body(req); } catch { return send(res, 400, { error: 'Bad request.', code: 'bad_request' }); }
        if (typeof b.password === 'string' && b.password.length <= 200 && verifyPassword(b.password, OWNER)) {
          await store.delAttempts(ip);
          const csrf = crypto.randomBytes(24).toString('base64url');
          const id = store.stateless ? Buffer.from(JSON.stringify({ csrf, exp: now + SESSION_MS })).toString('base64url') : crypto.randomBytes(32).toString('base64url');
          await store.putSession(sha(id), { csrf, exp: now + SESSION_MS });
          return send(res, 200, { ok: true, csrf }, { 'Set-Cookie': cookie(`${id}.${sign(id)}`, SESSION_MS / 1000) });
        }
        a.n++; await store.putAttempts(ip, a); await new Promise(r => setTimeout(r, 400));
        return send(res, 401, { error: 'Incorrect password.', code: 'bad_password' });
      }
      const s = await session(req);
      if (!s) return send(res, 401, { error: 'Not signed in.', code: 'unauthenticated' });
      if (s.expired) return send(res, 401, { error: 'Your session expired. Please sign in again.', code: 'expired' });
      const t = Buffer.from(String(req.headers['x-csrf-token'] || '')), c = Buffer.from(s.csrf);
      if (t.length !== c.length || !crypto.timingSafeEqual(t, c)) return send(res, 403, { error: 'Permission denied (security token mismatch). Reload and sign in again.', code: 'csrf' });
      if (url === '/api/logout') { await store.delSession(sha(s.id)); return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
      let b; try { b = await body(req); } catch { return send(res, 400, { error: 'Bad request.', code: 'bad_request' }); }
      const out = {};
      for (const [f, max] of Object.entries(FIELDS)) {
        const v = b[f] === undefined ? '' : b[f];
        if (typeof v !== 'string' || v.length > max) return send(res, 400, { error: `Invalid ${f}.`, code: 'invalid' });
        if ((f === 'github' || f === 'linkedin') && v && !/^https:\/\/\S+$/.test(v)) return send(res, 400, { error: `${f} must be an https:// URL.`, code: 'invalid' });
        out[f] = v.trim();
      }
      await store.setContent(out); return send(res, 200, out);
    } catch (e) {
      if (e.code === 'no_db') return send(res, 501, { error: 'Saving needs a database. Finish the Supabase step in START_HERE.md, then try again.', code: 'no_db' });
      console.error('API error:', e.message);
      return send(res, 502, { error: 'The storage service is unavailable right now. Check /api/health.', code: 'storage_down' });
    }
  };
}
module.exports = { createApp, SEC };
