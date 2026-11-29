'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { hashPassword, verifyPassword } = require('./lib/auth');

const PORT = Number(process.env.PORT) || 3000;
const PROD = process.env.NODE_ENV === 'production';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const ROOT = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const CFILE = path.join(DATA, 'content.json');
const SECRET = process.env.SESSION_SECRET || '';
if (SECRET.length < 32) { console.error('SESSION_SECRET must be set to a random string of at least 32 characters.'); process.exit(1); }

// Owner credential: a pre-computed hash (preferred) or a plaintext initial password that is hashed at boot and then discarded.
let OWNER_HASH = process.env.OWNER_PASSWORD_HASH || '';
if (!OWNER_HASH && process.env.OWNER_PASSWORD) OWNER_HASH = hashPassword(process.env.OWNER_PASSWORD);
delete process.env.OWNER_PASSWORD;
if (!OWNER_HASH) console.warn('WARNING: no OWNER_PASSWORD / OWNER_PASSWORD_HASH set. Owner login is disabled.');

const FIELDS = { department: 120, headline: 160, intro: 5000, github: 300, linkedin: 300 };
const sessions = new Map();
const attempts = new Map();
const SESSION_MS = 8 * 3600 * 1000, WINDOW_MS = 15 * 60 * 1000, MAX_TRIES = 5;
setInterval(() => { const t = Date.now(); for (const [k, v] of sessions) if (v.exp < t) sessions.delete(k); for (const [k, v] of attempts) if (v.reset < t) attempts.delete(k); }, 60000).unref();

const sign = id => crypto.createHmac('sha256', SECRET).update(id).digest('base64url');
const ip = req => (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
function readContent() { try { return JSON.parse(fs.readFileSync(CFILE, 'utf8')); } catch { return {}; } }
function getSession(req) {
  const m = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
  const [id, sig] = m[1].split('.'); if (!id || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(id));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const s = sessions.get(id); if (!s || s.exp < Date.now()) return null;
  return { id, ...s };
}
function send(res, code, obj, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(obj));
}
function body(req) {
  return new Promise((ok, no) => {
    let d = '', n = 0;
    req.on('data', c => { n += c.length; if (n > 100000) { no(new Error('too large')); req.destroy(); } else d += c; });
    req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { no(e); } });
    req.on('error', no);
  });
}
const sameOrigin = req => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } };
const cookie = (v, age) => `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${PROD ? '; Secure' : ''}`;

async function api(req, res, url) {
  if (url === '/api/content' && req.method === 'GET') return send(res, 200, readContent());
  if (url === '/api/me' && req.method === 'GET') { const s = getSession(req); return send(res, 200, s ? { authenticated: true, csrf: s.csrf } : { authenticated: false }); }
  if (!['POST', 'PUT'].includes(req.method)) return send(res, 404, { error: 'Not found' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'Bad origin' });

  if (url === '/api/login' && req.method === 'POST') {
    if (!OWNER_HASH) return send(res, 503, { error: 'Owner password is not configured on the server.' });
    const k = ip(req), now = Date.now(); let a = attempts.get(k);
    if (!a || a.reset < now) a = { n: 0, reset: now + WINDOW_MS };
    if (a.n >= MAX_TRIES) return send(res, 429, { error: 'Too many attempts. Try again later.' }, { 'Retry-After': Math.ceil((a.reset - now) / 1000) });
    let b; try { b = await body(req); } catch { return send(res, 400, { error: 'Bad request' }); }
    if (typeof b.password === 'string' && b.password.length <= 200 && verifyPassword(b.password, OWNER_HASH)) {
      attempts.delete(k);
      const id = crypto.randomBytes(32).toString('base64url'), csrf = crypto.randomBytes(24).toString('base64url');
      sessions.set(id, { csrf, exp: now + SESSION_MS });
      return send(res, 200, { ok: true, csrf }, { 'Set-Cookie': cookie(`${id}.${sign(id)}`, SESSION_MS / 1000) });
    }
    a.n++; attempts.set(k, a);
    await new Promise(r => setTimeout(r, 400));
    return send(res, 401, { error: 'Incorrect password.' });
  }

  const s = getSession(req);
  if (!s) return send(res, 401, { error: 'Not signed in.' });
  const t = Buffer.from(String(req.headers['x-csrf-token'] || '')), c = Buffer.from(s.csrf);
  if (t.length !== c.length || !crypto.timingSafeEqual(t, c)) return send(res, 403, { error: 'Bad CSRF token.' });

  if (url === '/api/logout' && req.method === 'POST') { sessions.delete(s.id); return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
  if (url === '/api/content' && req.method === 'PUT') {
    let b; try { b = await body(req); } catch { return send(res, 400, { error: 'Bad request' }); }
    const out = {};
    for (const [f, max] of Object.entries(FIELDS)) {
      const v = b[f] === undefined ? '' : b[f];
      if (typeof v !== 'string' || v.length > max) return send(res, 400, { error: `Invalid ${f}` });
      if ((f === 'github' || f === 'linkedin') && v && !/^https:\/\/\S+$/.test(v)) return send(res, 400, { error: `${f} must be an https:// URL` });
      out[f] = v.trim();
    }
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(CFILE + '.tmp', JSON.stringify(out, null, 2)); fs.renameSync(CFILE + '.tmp', CFILE);
    return send(res, 200, out);
  }
  return send(res, 404, { error: 'Not found' });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.woff2': 'font/woff2' };
const SEC = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
  ...(PROD ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {})
};
function serve(req, res, url) {
  let p; try { p = decodeURIComponent(url); } catch { res.writeHead(400, SEC); return res.end('Bad request'); }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.normalize(path.join(ROOT, p));
  if (!f.startsWith(ROOT + path.sep)) { res.writeHead(403, SEC); return res.end('Forbidden'); }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404, { ...SEC, 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(f).toLowerCase();
    res.writeHead(200, { ...SEC, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' });
    res.end(d);
  });
}
http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/api/')) { for (const [k, v] of Object.entries(SEC)) res.setHeader(k, v); return api(req, res, url).catch(() => send(res, 500, { error: 'Server error' })); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SEC); return res.end(); }
  serve(req, res, url);
}).listen(PORT, () => console.log(`Portfolio running on http://localhost:${PORT}`));
