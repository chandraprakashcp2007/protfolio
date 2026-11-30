'use strict';
// Storage adapters. "supabase" (PostgREST over HTTPS, service-role key kept server-side) is used when SUPABASE_URL is set; otherwise a local file store.
const fs = require('fs'), path = require('path');
function fileStore(dir) {
  const f = path.join(dir, 'content.json'), sessions = new Map(), attempts = new Map();
  return {
    kind: 'file',
    async getContent() { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } },
    async setContent(o) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 2)); fs.renameSync(f + '.tmp', f); },
    async putSession(k, s) { sessions.set(k, s); },
    async getSession(k) { return sessions.get(k) || null; },
    async delSession(k) { sessions.delete(k); },
    async getAttempts(ip) { return attempts.get(ip) || null; },
    async putAttempts(ip, a) { attempts.set(ip, a); },
    async delAttempts(ip) { attempts.delete(ip); },
    async health() { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); return true; }
  };
}
function statelessStore() {
  // Used on Vercel when Supabase is not configured: sign-in works (signed cookie), but content cannot be saved permanently.
  const attempts = new Map();
  return {
    kind: 'stateless', stateless: true,
    async getContent() { return {}; },
    async setContent() { const e = new Error('no database configured'); e.code = 'no_db'; throw e; },
    async putSession() {}, async getSession() { return null; }, async delSession() {},
    async getAttempts(ip) { return attempts.get(ip) || null; },
    async putAttempts(ip, a) { attempts.set(ip, a); },
    async delAttempts(ip) { attempts.delete(ip); },
    async health() { return true; }
  };
}
function supabaseStore(url, key) {
  const base = url.replace(/\/+$/, '') + '/rest/v1/';
  const H = (extra = {}) => ({ apikey: key, Authorization: 'Bearer ' + key, 'Accept-Profile': 'portfolio', 'Content-Profile': 'portfolio', 'Content-Type': 'application/json', ...extra });
  async function rq(method, p, body, extra) {
    const r = await fetch(base + p, { method, headers: H(extra), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`storage ${method} ${p.split('?')[0]} -> ${r.status}` + (r.status === 406 ? ' (schema "portfolio" is not exposed: Supabase > Project Settings > API > Exposed schemas)' : '') + (r.status === 401 || r.status === 403 ? ' (check SUPABASE_SERVICE_ROLE_KEY)' : '') + (r.status === 404 ? ' (owner_* tables missing: run supabase/migrations/001_portfolio_owner_tables.sql)' : ''));
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  const up = (t, row) => rq('POST', t, row, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  const one = async p => { const a = await rq('GET', p); return Array.isArray(a) && a[0] ? a[0] : null; };
  const q = encodeURIComponent;
  return {
    kind: 'supabase',
    async getContent() { const r = await one('owner_site_content?id=eq.1&select=data'); return (r && r.data) || {}; },
    async setContent(o) { await up('owner_site_content', { id: 1, data: o, updated_at: new Date().toISOString() }); },
    async putSession(k, s) { await up('owner_sessions', { id: k, csrf: s.csrf, expires_at: new Date(s.exp).toISOString() }); },
    async getSession(k) { const r = await one(`owner_sessions?id=eq.${q(k)}&select=csrf,expires_at`); return r ? { csrf: r.csrf, exp: Date.parse(r.expires_at) } : null; },
    async delSession(k) { await rq('DELETE', `owner_sessions?id=eq.${q(k)}`); },
    async getAttempts(ip) { const r = await one(`owner_login_attempts?ip=eq.${q(ip)}&select=n,reset_at`); return r ? { n: r.n, reset: Date.parse(r.reset_at) } : null; },
    async putAttempts(ip, a) { await up('owner_login_attempts', { ip, n: a.n, reset_at: new Date(a.reset).toISOString() }); },
    async delAttempts(ip) { await rq('DELETE', `owner_login_attempts?ip=eq.${q(ip)}`); },
    async health() { await rq('GET', 'owner_site_content?select=id&limit=1'); return true; }
  };
}
module.exports = env => env.SUPABASE_URL
  ? (env.SUPABASE_SERVICE_ROLE_KEY ? supabaseStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY) : (() => { throw new Error('SUPABASE_SERVICE_ROLE_KEY is required when SUPABASE_URL is set'); })())
  : (env.VERCEL ? statelessStore() : fileStore(env.DATA_DIR || path.join(__dirname, '..', 'data')));
