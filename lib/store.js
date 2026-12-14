'use strict';
// Storage adapters. "supabase" (PostgREST over HTTPS, service-role key kept server-side) is used when SUPABASE_URL is set; otherwise a local file store.
const fs = require('fs'), path = require('path');
const COLLECTIONS = ['projects', 'certificates', 'internships', 'skills', 'education', 'achievements', 'socialLinks'];
function fileStore(dir) {
  const f = path.join(dir, 'content.json'), sessions = new Map(), attempts = new Map();
  const read = () => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
  const write = o => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 2)); fs.renameSync(f + '.tmp', f); };
  const uploadDir = path.join(dir, 'uploads');
  return {
    kind: 'file',
    async getContent() { return read(); },
    async setContent(o) { write({ ...read(), ...o }); },
    async saveProfile(profile, publish) {
      const current = read(), draft = { ...(current.profileDraft || current.profilePublished || {}), ...profile };
      write({ ...current, profileDraft: draft, ...(publish ? { profilePublished: draft } : {}) });
    },
    async getItems(section) { return ((read().items || {})[section] || []).slice().sort((a, b) => a.sortOrder - b.sortOrder); },
    async putItem(section, item) {
      const current = read(), items = { ...(current.items || {}) }, list = items[section] || [];
      items[section] = [...list.filter(entry => entry.id !== item.id), item].sort((a, b) => a.sortOrder - b.sortOrder);
      write({ ...current, items });
    },
    async delItem(section, id) {
      const current = read(), items = { ...(current.items || {}) };
      items[section] = (items[section] || []).filter(entry => entry.id !== id);
      write({ ...current, items });
    },
    async getMedia() { return (read().mediaAssets || []).map(asset => ({ ...asset, url: `/api/media/file/${asset.id}` })); },
    async getMediaAsset(id) {
      const asset = (read().mediaAssets || []).find(entry => entry.id === id);
      return asset ? { ...asset, url: `/api/media/file/${asset.id}` } : null;
    },
    async putMedia(asset, bytes) {
      fs.mkdirSync(uploadDir, { recursive: true });
      const filename = path.join(uploadDir, asset.objectPath);
      fs.writeFileSync(filename, bytes, { flag: 'wx' });
      try {
        const current = read();
        write({ ...current, mediaAssets: [...(current.mediaAssets || []), asset] });
      } catch (error) {
        try { fs.unlinkSync(filename); } catch {}
        throw error;
      }
    },
    async delMedia(id) {
      const current = read(), assets = current.mediaAssets || [], asset = assets.find(entry => entry.id === id);
      if (!asset) return false;
      try { fs.unlinkSync(path.join(uploadDir, asset.objectPath)); } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      write({ ...current, mediaAssets: assets.filter(entry => entry.id !== id) });
      return true;
    },
    async readMedia(asset) { return fs.readFileSync(path.join(uploadDir, asset.objectPath)); },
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
    async saveProfile() { const e = new Error('no database configured'); e.code = 'no_db'; throw e; },
    async getItems() { return []; }, async putItem() { const e = new Error('no database configured'); e.code = 'no_db'; throw e; },
    async delItem() { const e = new Error('no database configured'); e.code = 'no_db'; throw e; },
    async getMedia() { return []; }, async getMediaAsset() { return null; },
    async putMedia() { const e = new Error('no database configured'); e.code = 'no_db'; throw e; },
    async delMedia() { const e = new Error('no database configured'); e.code = 'no_db'; throw e; },
    async readMedia() { const e = new Error('no database configured'); e.code = 'no_db'; throw e; },
    async putSession() {}, async getSession() { return null; }, async delSession() {},
    async getAttempts(ip) { return attempts.get(ip) || null; },
    async putAttempts(ip, a) { attempts.set(ip, a); },
    async delAttempts(ip) { attempts.delete(ip); },
    async health() { return true; }
  };
}
function supabaseStore(url, key) {
  const base = url.replace(/\/+$/, '') + '/rest/v1/';
  const storageBase = url.replace(/\/+$/, '') + '/storage/v1/';
  const H = (extra = {}) => ({ apikey: key, Authorization: 'Bearer ' + key, 'Accept-Profile': 'portfolio', 'Content-Profile': 'portfolio', 'Content-Type': 'application/json', ...extra });
  async function storageRq(method, p, body, extra = {}) {
    const r = await fetch(storageBase + p, { method, headers: { apikey: key, Authorization: 'Bearer ' + key, ...extra }, body, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`storage ${method} ${p.split('?')[0]} -> ${r.status}`);
    return r;
  }
  async function rq(method, p, body, extra) {
    const r = await fetch(base + p, { method, headers: H(extra), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`storage ${method} ${p.split('?')[0]} -> ${r.status}` + (r.status === 406 ? ' (schema "portfolio" is not exposed: Supabase > Project Settings > API > Exposed schemas)' : '') + (r.status === 401 || r.status === 403 ? ' (check SUPABASE_SERVICE_ROLE_KEY)' : '') + (r.status === 404 ? ' (owner_* tables or portfolio-public bucket missing: run migrations 001_portfolio_owner_tables.sql and 002_portfolio_cms.sql)' : ''));
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  const up = (t, row) => rq('POST', t, row, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  const one = async p => { const a = await rq('GET', p); return Array.isArray(a) && a[0] ? a[0] : null; };
  const q = encodeURIComponent;
  return {
    kind: 'supabase',
    async getContent() { const r = await one('owner_site_content?id=eq.1&select=data'); return (r && r.data) || {}; },
    async setContent(o) { await up('owner_site_content', { id: 1, data: o, updated_at: new Date().toISOString() }); },
    async saveProfile(profile, publish) {
      const current = await this.getContent(), draft = { ...(current.profileDraft || current.profilePublished || current), ...profile };
      await this.setContent({ ...current, profileDraft: draft, ...(publish ? { profilePublished: draft } : {}) });
    },
    async getItems(section) {
      if (!COLLECTIONS.includes(section)) return [];
      const rows = await rq('GET', `owner_portfolio_items?section=eq.${q(section)}&select=id,data,is_published,sort_order&order=sort_order.asc`);
      return (rows || []).map(row => ({ ...row.data, id: row.id, published: row.is_published, sortOrder: row.sort_order }));
    },
    async putItem(section, item) {
      await up('owner_portfolio_items', { id: item.id, section, data: item, is_published: item.published, sort_order: item.sortOrder, updated_at: new Date().toISOString() });
    },
    async delItem(section, id) { await rq('DELETE', `owner_portfolio_items?section=eq.${q(section)}&id=eq.${q(id)}`); },
    async getMedia() {
      const rows = await rq('GET', 'owner_media_assets?select=id,filename,object_path,mime_type,size_bytes,created_at&order=created_at.desc');
      return (rows || []).map(row => ({ id: row.id, filename: row.filename, objectPath: row.object_path, mimeType: row.mime_type, size: row.size_bytes, createdAt: row.created_at, url: `${url.replace(/\/+$/, '')}/storage/v1/object/public/portfolio-public/${row.object_path}` }));
    },
    async getMediaAsset(id) {
      const row = await one(`owner_media_assets?id=eq.${q(id)}&select=id,filename,object_path,mime_type,size_bytes,created_at`);
      return row ? { id: row.id, filename: row.filename, objectPath: row.object_path, mimeType: row.mime_type, size: row.size_bytes, createdAt: row.created_at, url: `${url.replace(/\/+$/, '')}/storage/v1/object/public/portfolio-public/${row.object_path}` } : null;
    },
    async putMedia(asset, bytes) {
      await storageRq('POST', `object/portfolio-public/${asset.objectPath}`, bytes, { 'Content-Type': asset.mimeType, 'x-upsert': 'false' });
      try {
        await up('owner_media_assets', { id: asset.id, filename: asset.filename, object_path: asset.objectPath, mime_type: asset.mimeType, size_bytes: asset.size, created_at: asset.createdAt });
      } catch (e) {
        await storageRq('DELETE', `object/portfolio-public/${asset.objectPath}`);
        throw e;
      }
    },
    async delMedia(id) {
      const asset = await this.getMediaAsset(id);
      if (!asset) return false;
      await storageRq('DELETE', `object/portfolio-public/${asset.objectPath}`);
      await rq('DELETE', `owner_media_assets?id=eq.${q(id)}`);
      return true;
    },
    async readMedia(asset) {
      const r = await storageRq('GET', `object/portfolio-public/${asset.objectPath}`);
      return Buffer.from(await r.arrayBuffer());
    },
    async putSession(k, s) { await up('owner_sessions', { id: k, csrf: s.csrf, expires_at: new Date(s.exp).toISOString() }); },
    async getSession(k) { const r = await one(`owner_sessions?id=eq.${q(k)}&select=csrf,expires_at`); return r ? { csrf: r.csrf, exp: Date.parse(r.expires_at) } : null; },
    async delSession(k) { await rq('DELETE', `owner_sessions?id=eq.${q(k)}`); },
    async getAttempts(ip) { const r = await one(`owner_login_attempts?ip=eq.${q(ip)}&select=n,reset_at`); return r ? { n: r.n, reset: Date.parse(r.reset_at) } : null; },
    async putAttempts(ip, a) { await up('owner_login_attempts', { ip, n: a.n, reset_at: new Date(a.reset).toISOString() }); },
    async delAttempts(ip) { await rq('DELETE', `owner_login_attempts?ip=eq.${q(ip)}`); },
    async health() {
      await rq('GET', 'owner_site_content?select=id&limit=1');
      await rq('GET', 'owner_portfolio_items?select=id&limit=1');
      await rq('GET', 'owner_media_assets?select=id&limit=1');
      await storageRq('GET', 'bucket/portfolio-public');
      return true;
    }
  };
}
module.exports = env => env.SUPABASE_URL
  ? (env.SUPABASE_SERVICE_ROLE_KEY ? supabaseStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY) : (() => { throw new Error('SUPABASE_SERVICE_ROLE_KEY is required when SUPABASE_URL is set'); })())
  : (env.VERCEL ? statelessStore() : fileStore(env.DATA_DIR || path.join(__dirname, '..', 'data')));
