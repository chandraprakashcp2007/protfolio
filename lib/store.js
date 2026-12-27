'use strict';
// Storage adapters. Supabase is the production persistence boundary; the file adapter is
// intentionally limited to local development. The service-role key never leaves this module.
const fs = require('fs'), path = require('path');
const COLLECTIONS = Object.keys(require('./validation').COLLECTIONS);
const { fileMessages, supabaseMessages } = require('./messages');
const byOrder = (a, b) => a.sortOrder - b.sortOrder;
const group = items => Object.fromEntries(COLLECTIONS.map(s => [s, items.filter(i => i.section === s).map(({ section, ...item }) => item).sort(byOrder)]));
// Applies a profile patch to the draft and, when publishing, to the published copy. Fields outside the patch keep their value,
// so publishing the resume never publishes unrelated profile drafts.
function mergeProfile(current, patch, publish) {
  const { profileDraft, profilePublished, items, mediaAssets, ...legacy } = current, base = profilePublished || legacy.profile || legacy;
  return { profileDraft: { ...(profileDraft || base), ...patch }, ...(publish ? { profilePublished: { ...base, ...patch } } : {}) };
}
function fileStore(dir) {
  const f = path.join(dir, 'content.json'), sessions = new Map(), attempts = new Map();
  // Only a missing file means "empty". A damaged file must raise an error: treating it as empty would let the next save erase everything.
  const read = () => {
    let raw; try { raw = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
    try { return JSON.parse(raw); } catch { throw new Error('content.json is not valid JSON; it was left untouched. Restore it from a backup.'); }
  };
  const write = o => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 2)); fs.renameSync(f + '.tmp', f); };
  const uploadDir = path.join(dir, 'uploads');
  return {
    kind: 'file', messages: fileMessages(dir),
    async getContent() { return read(); },
    async setContent(o) { write({ ...read(), ...o }); },
    async saveProfile(profile, publish) { const current = read(); write({ ...current, ...mergeProfile(current, profile, publish) }); },
    async getItems(section) { return ((read().items || {})[section] || []).slice().sort(byOrder); },
    async getAllItems() { const items = read().items || {}; return Object.fromEntries(COLLECTIONS.map(s => [s, (items[s] || []).slice().sort(byOrder)])); },
    async putItems(section, changed) {
      const current = read(), items = { ...(current.items || {}) }, ids = new Set(changed.map(i => i.id));
      items[section] = [...(items[section] || []).filter(entry => !ids.has(entry.id)), ...changed].sort(byOrder);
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
    signUpload: null, publicUrl: null,   // direct uploads and downloads exist only with Supabase storage
    async putSession(k, s) { sessions.set(k, s); },
    async getSession(k) { return sessions.get(k) || null; },
    async delSession(k) { sessions.delete(k); },
    async getAttempts(ip) { return attempts.get(ip) || null; },
    async putAttempts(ip, a) { attempts.set(ip, a); },
    async delAttempts(ip) { attempts.delete(ip); },
    async health() { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); return true; }
  };
}
function supabaseStore(url, key) {
  const base = url.replace(/\/+$/, '') + '/rest/v1/';
  const storageBase = url.replace(/\/+$/, '') + '/storage/v1/';
  const H = (extra = {}) => ({ apikey: key, Authorization: 'Bearer ' + key, 'Accept-Profile': 'portfolio', 'Content-Profile': 'portfolio', 'Content-Type': 'application/json', ...extra });
  async function storageRq(method, p, body, extra = {}) {
    const r = await fetch(storageBase + p, { method, headers: { apikey: key, Authorization: 'Bearer ' + key, ...extra }, body, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw Object.assign(new Error(`storage ${method} ${p.split('?')[0]} -> ${r.status}`), { status: r.status });
    return r;
  }
  async function rq(method, p, body, extra) {
    const r = await fetch(base + p, { method, headers: H(extra), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw Object.assign(new Error(`storage ${method} ${p.split('?')[0]} -> ${r.status}` + (r.status === 406 ? ' (schema "portfolio" is not exposed: Supabase > Project Settings > API > Exposed schemas)' : '') + (r.status === 401 || r.status === 403 ? ' (check SUPABASE_SERVICE_ROLE_KEY)' : '') + (r.status === 404 ? ' (owner_* tables or portfolio-public bucket missing: run migrations 001_portfolio_owner_tables.sql and 002_portfolio_cms.sql)' : '')), { status: r.status });
    if (method !== 'GET') return null;
    return r.json();
  }
  const up = (t, row) => rq('POST', t, row, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  const one = async p => { const a = await rq('GET', p); return Array.isArray(a) && a[0] ? a[0] : null; };
  const q = encodeURIComponent;
  return {
    kind: 'supabase', messages: supabaseMessages(rq, storageRq),
    async getContent() { const r = await one('owner_site_content?id=eq.1&select=data'); return (r && r.data) || {}; },
    async setContent(o) {
      // Merge at the persistence boundary so a legacy/general content save cannot erase
      // profile drafts or other CMS data stored in the same singleton JSON document.
      const current = await this.getContent();
      await up('owner_site_content', { id: 1, data: { ...current, ...o }, updated_at: new Date().toISOString() });
    },
    async saveProfile(profile, publish) {
      const current = await this.getContent();
      await up('owner_site_content', { id: 1, data: { ...current, ...mergeProfile(current, profile, publish) }, updated_at: new Date().toISOString() });
    },
    async getItems(section) {
      if (!COLLECTIONS.includes(section)) return [];
      const rows = await rq('GET', `owner_portfolio_items?section=eq.${q(section)}&select=id,data,is_published,sort_order&order=sort_order.asc`);
      return (rows || []).map(row => ({ ...row.data, id: row.id, published: row.is_published, sortOrder: row.sort_order }));
    },
    async getAllItems() {
      const rows = await rq('GET', 'owner_portfolio_items?select=id,section,data,is_published,sort_order&order=sort_order.asc');
      return group((rows || []).map(row => ({ ...row.data, id: row.id, section: row.section, published: row.is_published, sortOrder: row.sort_order })));
    },
    // One request, one statement: a reorder is saved completely or not at all.
    async putItems(section, items) {
      const updated_at = new Date().toISOString();
      await up('owner_portfolio_items', items.map(item => ({ id: item.id, section, data: item, is_published: item.published, sort_order: item.sortOrder, updated_at })));
    },
    async delItem(section, id) { await rq('DELETE', `owner_portfolio_items?section=eq.${q(section)}&id=eq.${q(id)}`); },
    async getMedia() {
      const rows = await rq('GET', 'owner_media_assets?select=id,filename,object_path,mime_type,size_bytes,created_at&order=created_at.desc');
      return (rows || []).map(row => ({ id: row.id, filename: row.filename, objectPath: row.object_path, mimeType: row.mime_type, size: row.size_bytes, createdAt: row.created_at, url: `/api/media/file/${row.id}` }));
    },
    async getMediaAsset(id) {
      const row = await one(`owner_media_assets?id=eq.${q(id)}&select=id,filename,object_path,mime_type,size_bytes,created_at`);
      return row ? { id: row.id, filename: row.filename, objectPath: row.object_path, mimeType: row.mime_type, size: row.size_bytes, createdAt: row.created_at, url: `/api/media/file/${row.id}` } : null;
    },
    async putMedia(asset, bytes) {
      await storageRq('POST', `object/portfolio-public/${asset.objectPath}`, bytes, { 'Content-Type': asset.mimeType, 'x-upsert': 'false' });
      try {
        await this.registerMedia(asset);
      } catch (e) {
        await storageRq('DELETE', `object/portfolio-public/${asset.objectPath}`);
        throw e;
      }
    },
    async delMedia(id) {
      const asset = await this.getMediaAsset(id);
      if (!asset) return false;
      // Remove metadata only after the object delete succeeds. This prevents a broken
      // storage request from reporting a successful delete while leaving a dangling DB row.
      await storageRq('DELETE', `object/portfolio-public/${asset.objectPath}`);
      await rq('DELETE', `owner_media_assets?id=eq.${q(id)}`);
      return true;
    },
    async readMedia(asset) {
      const r = await storageRq('GET', `object/portfolio-public/${asset.objectPath}`);
      return Buffer.from(await r.arrayBuffer());
    },
    // Files above the serverless request limit go straight from the owner's browser to storage with a single-use signed URL.
    async signUpload(objectPath) {
      const r = await storageRq('POST', `object/upload/sign/portfolio-public/${objectPath}`, '{}', { 'Content-Type': 'application/json' });
      return storageBase.replace(/\/$/, '') + (await r.json()).url;
    },
    // First bytes and total size of an object, without downloading it.
    async inspectObject(objectPath) {
      const r = await storageRq('GET', `object/portfolio-public/${objectPath}`, undefined, { Range: 'bytes=0-15' });
      const total = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
      const head = Buffer.from(await r.arrayBuffer());
      return { head: head.subarray(0, 16), size: total ? Number(total[1]) : head.length };
    },
    async registerMedia(asset) {
      await up('owner_media_assets', { id: asset.id, filename: asset.filename, object_path: asset.objectPath, mime_type: asset.mimeType, size_bytes: asset.size, created_at: asset.createdAt });
    },
    async removeObject(objectPath) { await storageRq('DELETE', `object/portfolio-public/${objectPath}`); },
    publicUrl(asset, download) { return `${storageBase}object/public/portfolio-public/${asset.objectPath}${download ? '?download=' + q(asset.filename) : ''}`; },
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
  : (env.VERCEL || env.NODE_ENV === 'production' ? (() => { throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for production persistence.'); })() : fileStore(env.DATA_DIR || path.join(__dirname, '..', 'data')));
