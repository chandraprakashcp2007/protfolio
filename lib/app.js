'use strict';
// Shared API handler used by server.js (local/Node host) and api/[...path].js (Vercel serverless).
const crypto = require('crypto');
const { hashPassword, verifyPassword } = require('./auth');
const makeStore = require('./store');

const FIELDS = { department: 120, headline: 160, intro: 5000, github: 300, linkedin: 300 };
const COLLECTIONS = {
  projects: { title: 160, description: 3000, technologies: 1000, link: 500, repo: 500, demo: 500, thumbnail: 1000, images: 5000 },
  certificates: { title: 200, issuer: 200, issueDate: 40, credentialUrl: 500, documentUrl: 1000, mediaId: 80, description: 2000 },
  internships: { role: 200, company: 200, startDate: 40, endDate: 40, description: 3000, link: 500 },
  skills: { name: 120, category: 120, level: 80 },
  education: { institution: 240, degree: 200, field: 200, startDate: 40, endDate: 40, description: 3000 },
  achievements: { title: 200, issuer: 200, date: 40, description: 2000, link: 500 },
  socialLinks: { label: 80, url: 500 }
};
const PROFILE_FIELDS = { fullName: 120, department: 120, headline: 160, intro: 5000, email: 254, phone: 50, location: 160, github: 500, linkedin: 500, website: 500, photoUrl: 1000, photoMediaId: 80, resumeUrl: 1000, resumeMediaId: 80 };
const SESSION_MS = 8 * 3600 * 1000, WINDOW_MS = 15 * 60 * 1000, MAX_TRIES = 5;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const SEC = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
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
  async function rawBody(req, max) {
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > max) throw new Error('too large');
      return req.body;
    }
    if (typeof req.body === 'string') {
      const bytes = Buffer.from(req.body);
      if (bytes.length > max) throw new Error('too large');
      return bytes;
    }
    return new Promise((ok, no) => {
      const chunks = []; let size = 0;
      req.on('data', chunk => {
        size += chunk.length;
        if (size > max) { no(new Error('too large')); req.destroy(); }
        else chunks.push(chunk);
      });
      req.on('end', () => ok(Buffer.concat(chunks)));
      req.on('error', no);
    });
  }
  const safeUrl = v => {
    if (!v) return true;
    try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
  };
  const safeAssetUrl = v => safeUrl(v) || /^\/api\/media\/file\/[0-9a-f-]{36}$/i.test(v);
  const validSection = s => Object.hasOwn(COLLECTIONS, s);
  const publicContent = async () => {
    const saved = await store.getContent();
    const profile = saved.profilePublished || saved.profile || saved;
    const result = { ...profile };
    for (const section of Object.keys(COLLECTIONS)) result[section] = (await store.getItems(section)).filter(item => item.published);
    const media = await store.getMedia();
    result.resume = profile.resumeMediaId ? media.find(asset => asset.id === profile.resumeMediaId) || null : (profile.resumeUrl ? { url: profile.resumeUrl } : null);
    return result;
  };
  const studioContent = async () => {
    const saved = await store.getContent();
    const collections = {};
    for (const section of Object.keys(COLLECTIONS)) collections[section] = await store.getItems(section);
    return {
      profile: saved.profileDraft || saved.profilePublished || saved.profile || Object.fromEntries(Object.keys(PROFILE_FIELDS).filter(k => saved[k] !== undefined).map(k => [k, saved[k]])),
      collections, media: await store.getMedia()
    };
  };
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
      if (url === '/api/content' && req.method === 'GET') return send(res, 200, await publicContent());
      if (url === '/api/studio' && req.method === 'GET') {
        const s = await session(req);
        if (!s || s.expired) return send(res, 401, { error: 'Sign in to open Owner Studio.', code: 'unauthenticated' });
        return send(res, 200, await studioContent());
      }
      if (url.startsWith('/api/media/file/') && req.method === 'GET') {
        const id = url.slice('/api/media/file/'.length);
        if (!/^[0-9a-f-]{36}$/i.test(id)) return send(res, 404, { error: 'Not found.', code: 'not_found' });
        const asset = await store.getMediaAsset(id);
        if (!asset) return send(res, 404, { error: 'Not found.', code: 'not_found' });
        const bytes = await store.readMedia(asset);
        res.writeHead(200, { 'Content-Type': asset.mimeType, 'Content-Length': bytes.length, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', ...SEC });
        return res.end(bytes);
      }
      if (url === '/api/me' && req.method === 'GET') { const s = await session(req); return send(res, 200, s && s.csrf ? { authenticated: true, csrf: s.csrf } : { authenticated: false, expired: !!(s && s.expired) }); }
      const itemMatch = /^\/api\/items\/([^/]+)(?:\/([^/]+))?$/.exec(url);
      const mediaMatch = /^\/api\/media\/([^/]+)$/.exec(url);
      const writable = ['/api/login', '/api/logout', '/api/content', '/api/profile', '/api/upload'].includes(url) || !!itemMatch || !!mediaMatch;
      if (!writable || !['POST', 'PUT', 'DELETE'].includes(req.method) || (req.method === 'DELETE' && !itemMatch?.[2] && !mediaMatch)) return send(res, 404, { error: 'Not found', code: 'not_found' });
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
      if (url === '/api/upload') {
        const mime = String(req.headers['content-type'] || '').toLowerCase().split(';')[0];
        const limits = { 'application/pdf': 15 * 1024 * 1024, 'image/jpeg': 8 * 1024 * 1024, 'image/png': 8 * 1024 * 1024, 'image/webp': 8 * 1024 * 1024, 'image/gif': 8 * 1024 * 1024 };
        if (!limits[mime]) return send(res, 400, { error: 'Upload a PDF, JPEG, PNG, WebP or GIF file.', code: 'invalid_file_type' });
        let bytes;
        try { bytes = await rawBody(req, limits[mime]); }
        catch (e) { return send(res, e.message === 'too large' ? 413 : 400, { error: e.message === 'too large' ? 'File exceeds the upload size limit.' : 'Invalid upload body.', code: e.message === 'too large' ? 'file_too_large' : 'bad_request' }); }
        const signature = mime === 'application/pdf' ? bytes.subarray(0, 5).toString() === '%PDF-' :
          mime === 'image/jpeg' ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff :
          mime === 'image/png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) :
          mime === 'image/gif' ? /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString()) :
          mime === 'image/webp' ? bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' : false;
        if (!bytes.length || !signature) return send(res, 400, { error: 'File contents do not match the selected type.', code: 'invalid_file' });
        let rawName = String(req.headers['x-file-name'] || 'upload');
        try { rawName = decodeURIComponent(rawName); } catch { return send(res, 400, { error: 'Invalid filename.', code: 'invalid' }); }
        rawName = rawName.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
        const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[mime];
        const id = crypto.randomUUID(), asset = { id, filename: rawName || `upload.${ext}`, objectPath: `${id}.${ext}`, mimeType: mime, size: bytes.length, createdAt: new Date().toISOString() };
        await store.putMedia(asset, bytes);
        const saved = await store.getMediaAsset(id);
        if (!saved) return send(res, 502, { error: 'The upload was not persisted. Please try again.', code: 'upload_not_persisted' });
        return send(res, 201, saved);
      }
      if (itemMatch) {
        const section = itemMatch[1], id = itemMatch[2];
        if (!validSection(section)) return send(res, 404, { error: 'Unknown collection.', code: 'not_found' });
        if (id && !/^[0-9a-f-]{36}$/i.test(id)) return send(res, 400, { error: 'Invalid entry ID.', code: 'invalid' });
        if (req.method === 'DELETE') {
          const current = (await store.getItems(section)).find(item => item.id === id);
          if (!current) return send(res, 404, { error: 'Entry not found.', code: 'not_found' });
          await store.delItem(section, id); return send(res, 200, { ok: true });
        }
        if (req.method === 'DELETE') return send(res, 405, { error: 'Method not allowed.', code: 'method_not_allowed' });
        let b; try { b = await body(req); } catch { return send(res, 400, { error: 'Bad request.', code: 'bad_request' }); }
        const schema = COLLECTIONS[section], out = {};
        for (const [field, max] of Object.entries(schema)) {
          const value = b[field] === undefined ? '' : b[field];
          if (typeof value !== 'string' || value.length > max) return send(res, 400, { error: `Invalid ${field}.`, code: 'invalid' });
          if (['link', 'repo', 'demo', 'credentialUrl', 'url'].includes(field) && !safeUrl(value)) return send(res, 400, { error: `${field} must be an https:// URL.`, code: 'invalid' });
          if (['thumbnail', 'documentUrl'].includes(field) && !safeAssetUrl(value)) return send(res, 400, { error: `${field} must be an https:// URL or uploaded asset.`, code: 'invalid' });
          if (field === 'images' && value.split(/\r?\n/).some(image => image.trim() && !safeAssetUrl(image.trim()))) return send(res, 400, { error: 'Each gallery image must be an https:// URL or uploaded asset.', code: 'invalid' });
          out[field] = value.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
        }
        if (!out.title && ['projects', 'certificates', 'achievements'].includes(section)) return send(res, 400, { error: 'A title is required.', code: 'invalid' });
        if (section === 'skills' && !out.name) return send(res, 400, { error: 'A skill name is required.', code: 'invalid' });
        if (out.mediaId) {
          const asset = await store.getMediaAsset(out.mediaId);
          if (!asset) return send(res, 400, { error: 'Certificate media must be uploaded to this portfolio first.', code: 'invalid_media' });
          out.documentUrl = asset.url;
        }
        const itemId = id || crypto.randomUUID();
        if (id && b.id && b.id !== id) return send(res, 400, { error: 'Entry ID cannot be changed.', code: 'invalid' });
        const sortOrder = b.sortOrder === undefined ? (id ? 0 : (await store.getItems(section)).length) : Number(b.sortOrder);
        if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000) return send(res, 400, { error: 'Invalid ordering value.', code: 'invalid' });
        const item = { ...out, id: itemId, published: b.published === true, sortOrder };
        await store.putItem(section, item); return send(res, id ? 200 : 201, item);
      }
      if (url === '/api/profile') {
        let b; try { b = await body(req); } catch { return send(res, 400, { error: 'Bad request.', code: 'bad_request' }); }
        if (!b.profile || typeof b.profile !== 'object' || Array.isArray(b.profile) || typeof b.publish !== 'boolean') return send(res, 400, { error: 'Invalid profile payload.', code: 'invalid' });
        const profile = {};
        for (const [field, max] of Object.entries(PROFILE_FIELDS)) {
          const value = b.profile[field] === undefined ? '' : b.profile[field];
          if (typeof value !== 'string' || value.length > max) return send(res, 400, { error: `Invalid ${field}.`, code: 'invalid' });
          if (field === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return send(res, 400, { error: 'Enter a valid contact email address.', code: 'invalid' });
          if (['github', 'linkedin', 'website'].includes(field) && !safeUrl(value)) return send(res, 400, { error: `${field} must be an https:// URL.`, code: 'invalid' });
          if (['photoUrl', 'resumeUrl'].includes(field) && !safeAssetUrl(value)) return send(res, 400, { error: `${field} must be an https:// URL or uploaded asset.`, code: 'invalid' });
          profile[field] = value.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
        }
        for (const [idField, urlField, type] of [['photoMediaId', 'photoUrl', 'image/'], ['resumeMediaId', 'resumeUrl', 'application/pdf']]) {
          if (!profile[idField]) continue;
          const asset = await store.getMediaAsset(profile[idField]);
          if (!asset || !asset.mimeType.startsWith(type)) return send(res, 400, { error: `${idField} must refer to an uploaded ${type === 'image/' ? 'image' : 'PDF'}.`, code: 'invalid_media' });
          profile[urlField] = asset.url;
        }
        await store.saveProfile(profile, b.publish); return send(res, 200, { profile, published: b.publish });
      }
      if (mediaMatch && req.method === 'DELETE') {
        const id = mediaMatch[1], assets = await store.getMedia(), asset = assets.find(entry => entry.id === id);
        if (!/^[0-9a-f-]{36}$/i.test(id)) return send(res, 400, { error: 'Invalid media ID.', code: 'invalid' });
        if (!asset) return send(res, 404, { error: 'Media asset not found.', code: 'not_found' });
        const content = await store.getContent(), refs = [content.profileDraft, content.profilePublished].filter(Boolean);
        for (const section of Object.keys(COLLECTIONS)) refs.push(...await store.getItems(section));
        if (refs.some(record => record.photoMediaId === id || record.resumeMediaId === id || record.mediaId === id || record.thumbnail === asset.url || record.images?.includes?.(asset.url) || record.documentUrl === asset.url)) {
          return send(res, 409, { error: 'This asset is still used by portfolio content. Remove its references before deleting it.', code: 'media_in_use' });
        }
        await store.delMedia(id); return send(res, 200, { ok: true });
      }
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
