'use strict';
// Shared API handler used by server.js (local/Node host) and api/index.js (Vercel serverless).
const crypto = require('crypto');
const { hashPassword, verifyPassword } = require('./auth');
const makeStore = require('./store');

const { ValidationError, COLLECTIONS, PROFILE, PROFILE_DEFAULTS, UUID, FILE_TYPES, isPlainObject, cleanText, cleanFilename, validateRecord, validatePatch, validateContact, keyOf } = require('./validation');
const { mergeSkills, catalog } = require('./skills');
const { makeMailer } = require('./email');
const { STATUSES, LIMIT, idFor } = require('./messages');

const FIELDS = { department: 120, headline: 160, intro: 5000, github: 300, linkedin: 300 };
// Vercel functions cannot receive or return more than 4.5 MB; larger files go directly to and from storage.
const PROXY_MAX = 4 * 1024 * 1024;
const CONTACT_MAX = 5, CONTACT_WINDOW_MS = 60 * 60 * 1000;
const SESSION_MS = 8 * 3600 * 1000, WINDOW_MS = 15 * 60 * 1000, MAX_TRIES = 5;
const METHODS = [[/^\/api\/(content)$/, ['GET', 'PUT', 'POST']], [/^\/api\/(studio|me)$/, ['GET']], [/^\/api\/media\/file\/[^/]+$/, ['GET']], [/^\/api\/(contact|login|logout|upload|upload\/sign|upload\/complete|preview)$/, ['POST']], [/^\/api\/profile$/, ['POST', 'PUT']], [/^\/api\/messages(\/unread)?$/, ['GET']], [/^\/api\/messages\/[^/]+$/, ['PUT', 'DELETE']], [/^\/api\/messages\/[^/]+\/notify$/, ['POST']], [/^\/api\/items\/[^/]+$/, ['POST']], [/^\/api\/items\/[^/]+\/[^/]+$/, ['PUT', 'DELETE']], [/^\/api\/media\/[^/]+$/, ['DELETE']], [/^\/api\/reorder\/[^/]+$/, ['PUT', 'POST']]];
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const SEC = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' blob: https://*.supabase.co; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()', 'Cross-Origin-Opener-Policy': 'same-origin'
};

function createApp(env = process.env) {
  const SECRET = env.SESSION_SECRET || '';
  const PROD = env.NODE_ENV === 'production' || !!env.VERCEL;
  const TRUST = env.TRUST_PROXY === '1' || !!env.VERCEL;
  const configError = SECRET.length < 32 ? 'SESSION_SECRET is missing or shorter than 32 characters.' : '';
  let OWNER = env.OWNER_PASSWORD_HASH || (env.OWNER_PASSWORD ? hashPassword(env.OWNER_PASSWORD) : '');
  let store, storeError = '';
  try { store = makeStore(env); } catch (e) { storeError = e.message; }
  const mailer = makeMailer(env);

  const sign = id => crypto.createHmac('sha256', SECRET).update(id).digest('base64url');
  const ipOf = req => (TRUST && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || (req.socket && req.socket.remoteAddress) || '?';
  const cookie = (v, age) => `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${PROD ? '; Secure' : ''}`;
  const send = (res, code, obj, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SEC, ...h }); res.end(JSON.stringify(obj)); };
  const sameOrigin = req => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } };

  const tooLarge = () => new ValidationError('The request is too large.', undefined, 'too_large');
  async function rawBody(req, max) {
    if (Buffer.isBuffer(req.body) || typeof req.body === 'string') {
      const bytes = Buffer.from(req.body);
      if (bytes.length > max) throw tooLarge();
      return bytes;
    }
    return new Promise((ok, no) => {
      let chunks = [], size = 0;
      // Past the limit the rest is discarded instead of cutting the connection, so the browser can read the error message.
      req.on('data', chunk => { size += chunk.length; if (size > max) { chunks = []; no(tooLarge()); } else chunks.push(chunk); });
      req.on('end', () => ok(Buffer.concat(chunks)));
      req.on('error', no);
    });
  }
  // Always resolves to a plain object, or throws a ValidationError that explains the problem.
  async function body(req) {
    let b;
    try {
      b = req.body;   // On Vercel this getter parses JSON and throws when it is malformed.
      if (b === undefined || b === null || typeof b === 'string' || Buffer.isBuffer(b)) { const raw = (await rawBody(req, 100000)).toString('utf8'); b = raw.trim() ? JSON.parse(raw) : {}; }
    } catch (e) {
      if (e instanceof ValidationError) throw e;
      throw new ValidationError('The request was not valid JSON, so nothing was changed.', undefined, 'invalid_json');
    }
    if (!isPlainObject(b)) throw new ValidationError('The request must be a JSON object, so nothing was changed.', undefined, 'invalid_json');
    return b;
  }
  const validSection = s => Object.hasOwn(COLLECTIONS, s);
  const pickProfile = p => ({ ...PROFILE_DEFAULTS, ...Object.fromEntries(Object.keys(PROFILE).filter(k => typeof p[k] === 'string').map(k => [k, p[k]])) });
  const publicAsset = a => a ? { id: a.id, filename: a.filename, mimeType: a.mimeType, size: a.size, url: a.url } : null;
  const load = () => Promise.all([store.getContent(), store.getAllItems(), store.getMedia()]);
  const publishedProfile = saved => pickProfile(saved.profilePublished || saved.profile || saved);
  // Originals can carry camera and location data, so their addresses are for the owner only.
  const ownerOnly = /Original$|^(?:createdAt|updatedAt)$/, visible = o => Object.fromEntries(Object.entries(o).filter(([k]) => !ownerOnly.test(k)));
  const publicContent = async () => { const [saved, items, media] = await load(); return assemble(publishedProfile(saved), items, media); };
  const assemble = (profile, items, media) => {
    const find = id => publicAsset(media.find(a => a.id === id));
    const result = visible(profile);
    for (const section of Object.keys(COLLECTIONS)) result[section] = items[section].filter(item => item.published).map(visible);
    result.skills = mergeSkills(result.skills, result.projects);
    result.socialLinks = result.socialLinks.filter(link => link.active !== false);
    result.internships = result.internships.map(i => ({ ...i, document: i.mediaId ? find(i.mediaId) : null }));
    result.certificates = result.certificates.map(c => ({ ...c, document: c.mediaId ? find(c.mediaId) : null }));
    result.resume = profile.resumeMediaId ? find(profile.resumeMediaId) : (profile.resumeUrl ? { url: profile.resumeUrl } : null);
    // Unpublishing the resume hides the file as well as the section; the owner's record keeps it.
    if (profile.resumeHidden) Object.assign(result, { resume: null, resumeUrl: '', resumeMediaId: '', resumeTitle: '', resumeSummary: '', resumeUpdated: '' });
    delete result.resumeHidden; result.contactEnabled = true;
    return result;
  };
  const studioContent = async () => {
    const [saved, collections, media] = await load();
    const published = publishedProfile(saved), profile = saved.profileDraft ? pickProfile(saved.profileDraft) : published;
    return { profile, profileHasDraft: Object.keys(PROFILE).some(k => (profile[k] || '') !== (published[k] || '')), collections, media, contactEnabled: mailer.configured, catalog,
      // Which projects use each technology, counted the same way as on the public page.
      skillUse: mergeSkills(collections.skills.filter(s => s.published).map(s => ({ ...s, hidden: false })), collections.projects.filter(p => p.published)),
      resumeStatus: published.resumeUrl ? (published.resumeHidden ? 'Unpublished' : 'Published') : profile.resumeUrl ? 'Draft' : 'Not uploaded' };
  };
  const siteUrl = req => (env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL : `${PROD ? 'https' : 'http'}://${req.headers.host}`)).replace(/\/+$/, '');
  // Sends the alert for a message that is already stored and records what happened: pending -> sent | failed. Never throws:
  // whatever goes wrong here, the message stays where it is. "sent" is written only with the provider's own id.
  async function notify(req, m) {
    const save = patch => store.messages.update(m.id, patch).catch(e => console.error('Alert status not recorded:', e.message)), at = () => new Date().toISOString(), emailAttempts = (m.emailAttempts || 0) + 1;
    let result;
    try {
      if (m.emailAttempts || m.emailStatus !== 'pending') await save({ emailStatus: 'pending', emailError: '', emailAt: at() });
      const saved = await store.getContent(), to = env.CONTACT_TO_EMAIL || publishedProfile(saved).email;
      if (!to) throw Object.assign(new Error('no owner address'), { reason: 'no_address' });
      result = { emailStatus: 'sent', emailError: '', emailId: await mailer.send({ ...m, to, studioUrl: siteUrl(req) + '/#inbox' }) };
    } catch (e) { console.error('Contact alert failed:', e.message); result = { emailStatus: 'failed', emailError: e.reason || 'unavailable' }; }
    result = { ...result, emailAttempts, emailAt: at() }; await save(result); return result;
  }
  // Lets work continue after the answer has been sent. Vercel offers this through its request context; without it the work is awaited there.
  async function afterAnswer(work) {
    const wait = globalThis[Symbol.for('@vercel/request-context')]?.get?.()?.waitUntil;
    if (wait) wait(work); else if (env.VERCEL) await work;
  }
  async function checkItem(section, input, current) {
    const out = validateRecord(COLLECTIONS[section], input, current);
    if (out.mediaId) {
      const asset = await store.getMediaAsset(out.mediaId);
      if (!asset) throw new ValidationError('Upload the certificate file to this portfolio first.', 'mediaId', 'invalid_media');
      out.documentUrl = asset.url;
    }
    return out;
  }
  async function checkProfile(input) {
    const profile = validatePatch(PROFILE, input);
    for (const [idField, urlField, type, label] of [['photoMediaId', 'photoUrl', 'image/', 'photograph must be an uploaded image'], ['resumeMediaId', 'resumeUrl', 'application/pdf', 'resume must be an uploaded PDF']]) {
      if (!profile[idField]) continue;
      const asset = await store.getMediaAsset(profile[idField]);
      if (!asset || !asset.mimeType.startsWith(type)) throw new ValidationError(`The ${label}.`, idField, 'invalid_media');
      profile[urlField] = asset.url;
    }
    return profile;
  }
  async function session(req) {
    const m = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
    const [id, sig] = m[1].split('.'); if (!id || !sig) return null;
    const a = Buffer.from(sig), b = Buffer.from(sign(id)); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const s = await store.getSession(sha(id)); if (!s) return { expired: true };
    if (s.exp < Date.now()) { await store.delSession(sha(id)).catch(() => {}); return { expired: true }; }
    return { id, ...s };
  }

  return async function handle(req, res) {
    const parsed = new URL(req.url, 'http://x');
    // A rewrite may hand over the destination (/api/index?__path=items/x) instead of the original path.
    const path = /^\/api(?:\/index)?\/?$/.test(parsed.pathname) && parsed.searchParams.has('__path') ? '/api/' + parsed.searchParams.get('__path') : parsed.pathname;
    const url = path.replace(/\/+$/, '') || '/';
    try {
      if (url === '/api/health') {
        const out = { ok: true, runtime: 'node', storage: store ? store.kind : 'unconfigured', ownerPasswordConfigured: !!OWNER, sessionSecretConfigured: !configError, emailConfigured: mailer.configured, problems: [] };
        if (configError) out.problems.push(configError);
        if (storeError) out.problems.push(storeError);
        if (!OWNER) out.problems.push('No OWNER_PASSWORD_HASH / OWNER_PASSWORD set.');
        if (store) { try { await store.health(); out.storageReachable = true; } catch (e) { out.storageReachable = false; out.problems.push('Storage unreachable: ' + e.message); } }
        if (out.storageReachable) { try { out.inbox = await store.messages.ready(); await store.messages.verifyWrite(); out.inboxWritable = true; } catch (e) { out.inbox = 'unavailable'; out.problems.push('Contact inbox unavailable: ' + e.message + ' (run migration 004_portfolio_message_delivery.sql)'); } }
        out.ok = out.problems.length === 0; return send(res, out.ok ? 200 : 503, out);
      }
      const known = METHODS.find(([p]) => p.test(url));
      if (known && !known[1].includes(req.method)) return send(res, 405, { error: `This address does not accept ${req.method} requests.`, code: 'method_not_allowed' }, { Allow: known[1].join(', ') });
      if (configError || storeError) return send(res, 503, { error: 'Server is misconfigured. Check /api/health.', code: 'misconfigured' });
      if (url === '/api/content' && req.method === 'GET') { const t = Date.now(), content = await publicContent(); return send(res, 200, content, { 'Server-Timing': `db;dur=${Date.now() - t}` }); }
      if (url === '/api/studio' && req.method === 'GET') {
        const s = await session(req);
        if (!s || s.expired) return send(res, 401, { error: 'Sign in to open Owner Studio.', code: 'unauthenticated' });
        return send(res, 200, await studioContent());
      }
      if (url.startsWith('/api/media/file/') && req.method === 'GET') {
        const id = url.slice('/api/media/file/'.length);
        if (!UUID.test(id)) return send(res, 404, { error: 'Not found.', code: 'not_found' });
        const asset = await store.getMediaAsset(id), download = parsed.searchParams.has('download');
        if (!asset) return send(res, 404, { error: 'Not found.', code: 'not_found' });
        // Drafts, originals and files taken off the page are for the signed-in owner only.
        const open = JSON.stringify(await publicContent()).includes(id);
        if (!open) { const s = await session(req); if (!s || s.expired) return send(res, 404, { error: 'Not found.', code: 'not_found' }); }
        const cache = open ? 'public, max-age=3600' : 'private, no-store';
        if (store.publicUrl && asset.size > PROXY_MAX) { res.writeHead(302, { Location: store.publicUrl(asset, download), 'Cache-Control': cache, ...SEC }); return res.end(); }
        const bytes = await store.readMedia(asset);
        const ascii = asset.filename.replace(/[^\x20-\x7e]|["\\%]/g, '_'), encoded = encodeURIComponent(asset.filename).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
        res.writeHead(200, { ...SEC, 'Content-Type': asset.mimeType, 'Content-Length': bytes.length, 'Cache-Control': cache, 'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encoded}` });
        return res.end(bytes);
      }
      if (url === '/api/me' && req.method === 'GET') { const s = await session(req); return send(res, 200, s && s.csrf ? { authenticated: true, csrf: s.csrf } : { authenticated: false, expired: !!(s && s.expired) }); }
      if (url === '/api/contact' && req.method === 'POST') {
        if (!sameOrigin(req)) return send(res, 403, { error: 'Request blocked (bad origin).', code: 'origin' });
        const b = await body(req);
        // Hidden field: people never see it, form-filling bots complete it.
        if (b.company) return send(res, 400, { error: 'The message was not sent. Please email me directly.', code: 'rejected' });
        const message = validateContact(b);
        const { submissionId, ...content } = message, now = Date.now(), id = submissionId ? idFor(submissionId) : crypto.randomUUID();
        const failed = e => { console.error('Message could not be stored:', e.message); return send(res, 503, { error: 'Your message could not be saved. Nothing was sent. Please try again or email me directly.', code: 'not_saved' }); };
        // The same submission sent again (for example after a lost answer) is confirmed, not stored or announced twice.
        if (submissionId) { try { if (await store.messages.get(id)) return send(res, 200, { ok: true, stored: true, duplicate: true }); } catch (e) { return failed(e); } }
        const key = 'contact:' + sha(ipOf(req)); let a = await store.getAttempts(key);
        if (!a || a.reset < now) a = { n: 0, reset: now + CONTACT_WINDOW_MS };
        if (a.n >= CONTACT_MAX) return send(res, 429, { error: 'Too many messages from this connection. Please try again later or email me directly.', code: 'rate_limited' }, { 'Retry-After': Math.ceil((a.reset - now) / 1000) });
        await store.putAttempts(key, { ...a, n: a.n + 1 });
        const createdAt = new Date(now).toISOString(), m = { id, submissionId: submissionId || null, ...content, status: 'new', createdAt, emailStatus: mailer.configured ? 'pending' : 'off', emailError: '', emailAttempts: 0, emailId: '', emailAt: null };
        let duplicate; try { ({ duplicate } = await store.messages.add(m)); } catch (e) { return failed(e); }
        // Stored and read back: from here the visitor's answer no longer depends on email.
        if (mailer.configured && !duplicate) await afterAnswer(notify(req, m));
        return send(res, 200, { ok: true, stored: true, duplicate });
      }
      const messageMatch = /^\/api\/messages(?:\/([^/]+)(\/notify)?)?$/.exec(url);
      if (messageMatch && req.method === 'GET') {
        const s = await session(req);
        if (!s || s.expired) return send(res, 401, { error: 'Sign in to read messages.', code: 'unauthenticated' });
        if (messageMatch[1] === 'unread') return send(res, 200, { unread: await store.messages.unread() });
        if (messageMatch[1]) return send(res, 404, { error: 'Not found.', code: 'not_found' });
        const messages = await store.messages.list(); return send(res, 200, { messages, truncated: messages.length >= LIMIT, emailConfigured: mailer.configured });
      }
      const itemMatch = /^\/api\/items\/([^/]+)(?:\/([^/]+))?$/.exec(url);
      const mediaMatch = /^\/api\/media\/([^/]+)$/.exec(url), reorderMatch = /^\/api\/reorder\/([^/]+)$/.exec(url);
      const writable = ['/api/login', '/api/logout', '/api/content', '/api/profile', '/api/preview', '/api/upload', '/api/upload/sign', '/api/upload/complete'].includes(url) || !!itemMatch || !!mediaMatch || !!reorderMatch || !!messageMatch?.[1];
      if (!writable || !['POST', 'PUT', 'DELETE'].includes(req.method) || (req.method === 'DELETE' && !itemMatch?.[2] && !mediaMatch && !messageMatch)) return send(res, 404, { error: 'Not found', code: 'not_found' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Request blocked (bad origin).', code: 'origin' });

      if (url === '/api/login') {
        if (!OWNER) return send(res, 503, { error: 'Owner password is not configured on the server.', code: 'no_owner' });
        const ip = ipOf(req), now = Date.now(); let a = await store.getAttempts(ip);
        if (!a || a.reset < now) a = { n: 0, reset: now + WINDOW_MS };
        if (a.n >= MAX_TRIES) return send(res, 429, { error: 'Too many attempts. Try again in a few minutes.', code: 'rate_limited' }, { 'Retry-After': Math.ceil((a.reset - now) / 1000) });
        // Counted before the check, so parallel guesses cannot slip past the limit.
        const b = await body(req); a.n++; await store.putAttempts(ip, a);
        if (typeof b.password === 'string' && b.password.length <= 200 && verifyPassword(b.password, OWNER)) {
          await store.delAttempts(ip);
          const csrf = crypto.randomBytes(24).toString('base64url');
          const id = crypto.randomBytes(32).toString('base64url');
          await store.putSession(sha(id), { csrf, exp: now + SESSION_MS });
          return send(res, 200, { ok: true, csrf }, { 'Set-Cookie': cookie(`${id}.${sign(id)}`, SESSION_MS / 1000) });
        }
        await new Promise(r => setTimeout(r, 400));
        return send(res, 401, { error: 'Incorrect password.', code: 'bad_password' });
      }
      const s = await session(req);
      if (!s) return send(res, 401, { error: 'Not signed in.', code: 'unauthenticated' });
      if (s.expired) return send(res, 401, { error: 'Your session expired. Please sign in again.', code: 'expired' });
      const t = Buffer.from(String(req.headers['x-csrf-token'] || '')), c = Buffer.from(s.csrf);
      if (t.length !== c.length || !crypto.timingSafeEqual(t, c)) return send(res, 403, { error: 'Permission denied (security token mismatch). Reload and sign in again.', code: 'csrf' });
      if (url === '/api/logout') { await store.delSession(sha(s.id)); return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
      if (url === '/api/upload') {
        const mime = String(req.headers['content-type'] || '').toLowerCase().split(';')[0], type = Object.hasOwn(FILE_TYPES, mime) && FILE_TYPES[mime];
        if (!type) return send(res, 400, { error: 'Upload a PDF, JPEG, PNG, WebP or GIF file.', code: 'invalid_file_type' });
        let bytes;
        try { bytes = await rawBody(req, type.max); }
        catch (e) { return e.code === 'too_large' ? send(res, 413, { error: `The file is larger than the ${type.max / 1048576} MB limit.`, code: 'file_too_large' }) : send(res, 400, { error: 'Invalid upload body.', code: 'bad_request' }); }
        if (!bytes.length || !type.test(bytes)) return send(res, 400, { error: 'File contents do not match the selected type.', code: 'invalid_file' });
        let rawName = String(req.headers['x-file-name'] || 'upload');
        try { rawName = decodeURIComponent(rawName); } catch { return send(res, 400, { error: 'Invalid filename.', code: 'invalid' }); }
        const id = crypto.randomUUID(), asset = { id, filename: cleanFilename(rawName, type.ext), objectPath: `${id}.${type.ext}`, mimeType: mime, size: bytes.length, createdAt: new Date().toISOString() };
        await store.putMedia(asset, bytes);
        const saved = await store.getMediaAsset(id);
        if (!saved) return send(res, 502, { error: 'The upload was not persisted. Please try again.', code: 'upload_not_persisted' });
        return send(res, 201, saved);
      }
      if (url === '/api/upload/sign' || url === '/api/upload/complete') {
        const b = await body(req), type = typeof b.mimeType === 'string' && Object.hasOwn(FILE_TYPES, b.mimeType) && FILE_TYPES[b.mimeType];
        if (!type) return send(res, 400, { error: 'Upload a PDF, JPEG, PNG, WebP or GIF file.', code: 'invalid_file_type' });
        if (!store.signUpload) return url.endsWith('sign') ? send(res, 200, { direct: false }) : send(res, 404, { error: 'Not found', code: 'not_found' });
        if (url.endsWith('sign')) {
          if (!Number.isInteger(b.size) || b.size <= 0 || b.size > type.max) return send(res, 413, { error: `The file is larger than the ${type.max / 1048576} MB limit.`, code: 'file_too_large' });
          const id = crypto.randomUUID();
          return send(res, 200, { direct: true, id, uploadUrl: await store.signUpload(`${id}.${type.ext}`) });
        }
        if (typeof b.id !== 'string' || !UUID.test(b.id)) return send(res, 400, { error: 'Invalid upload ID.', code: 'invalid' });
        if (await store.getMediaAsset(b.id)) return send(res, 409, { error: 'This upload is already complete.', code: 'conflict' });
        const objectPath = `${b.id}.${type.ext}`, { head, size } = await store.inspectObject(objectPath);
        // The browser wrote this object, so its real bytes and size are checked before it becomes part of the portfolio.
        if (!size || size > type.max || !type.test(head)) { await store.removeObject(objectPath); return send(res, 400, { error: 'File contents do not match the selected type.', code: 'invalid_file' }); }
        await store.registerMedia({ id: b.id, filename: cleanFilename(b.filename, type.ext), objectPath, mimeType: b.mimeType, size, createdAt: new Date().toISOString() });
        return send(res, 201, await store.getMediaAsset(b.id));
      }
      if (messageMatch) {
        const id = messageMatch[1];
        if (!UUID.test(id)) return send(res, 400, { error: 'Invalid message ID.', code: 'invalid' });
        const gone = { error: 'This message no longer exists.', code: 'not_found' };
        if (req.method === 'DELETE') return await store.messages.remove(id) ? send(res, 200, { ok: true }) : send(res, 404, gone);
        if (messageMatch[2]) {
          if (!mailer.configured) return send(res, 409, { error: 'Email alerts are not set up: RESEND_API_KEY is missing on the server.', code: 'email_not_configured' });
          const m = await store.messages.get(id); if (!m) return send(res, 404, gone);
          if (m.emailStatus === 'sent') return send(res, 409, { error: 'This alert was already sent.', code: 'already_sent' });
          if (m.emailStatus === 'pending' && Date.now() - Date.parse(m.emailAt || m.createdAt) < 60000) return send(res, 409, { error: 'This alert is being sent right now.', code: 'in_progress' });
          return send(res, 200, { id, ...await notify(req, m) });
        }
        const { status } = await body(req);
        if (!STATUSES.includes(status)) return send(res, 400, { error: 'Unknown message status.', code: 'invalid' });
        return await store.messages.update(id, { status }) ? send(res, 200, { id, status }) : send(res, 404, gone);
      }
      if (reorderMatch) {
        const section = reorderMatch[1];
        if (!validSection(section)) return send(res, 404, { error: 'Unknown collection.', code: 'not_found' });
        const { ids } = await body(req), items = await store.getItems(section), byId = new Map(items.map(i => [i.id, i]));
        if (!Array.isArray(ids) || ids.length !== items.length || new Set(ids).size !== ids.length || !ids.every(id => byId.has(id))) return send(res, 409, { error: 'The list changed since you opened it. Reload Owner Studio and try again.', code: 'conflict' });
        const ordered = ids.map((id, sortOrder) => ({ ...byId.get(id), sortOrder }));
        if (ordered.length) await store.putItems(section, ordered);
        return send(res, 200, { items: ordered });
      }
      if (itemMatch) {
        const section = itemMatch[1], id = itemMatch[2];
        if (!validSection(section)) return send(res, 404, { error: 'Unknown collection.', code: 'not_found' });
        if (id && !UUID.test(id)) return send(res, 400, { error: 'Invalid entry ID.', code: 'invalid' });
        const items = await store.getItems(section); let current = id && items.find(item => item.id === id);
        if (id && !current) return send(res, 404, { error: 'Entry not found. It may have been deleted.', code: 'not_found' });
        if (req.method === 'DELETE') { await store.delItem(section, id); return send(res, 200, { ok: true }); }
        const b = await body(req);
        if (id && b.id && b.id !== id) return send(res, 400, { error: 'Entry ID cannot be changed.', code: 'invalid' });
        // The editor picks the id of a new entry, so saving again after a lost answer updates that entry instead of adding a second one.
        const newId = !id && typeof b.id === 'string' && UUID.test(b.id) ? b.id : ''; if (newId) current = items.find(i => i.id === newId);
        const out = await checkItem(section, b, current || {});
        const twin = section === 'skills' && items.find(s => s.id !== (id || newId) && keyOf(s.name) === keyOf(out.name));
        if (twin) return send(res, 409, { error: `“${twin.name}” is already in your skills. Edit that entry instead.`, code: 'duplicate', field: 'name' });
        const sortOrder = b.sortOrder === undefined ? (current ? current.sortOrder : items.reduce((n, i) => Math.max(n, i.sortOrder + 1), 0)) : b.sortOrder;
        if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000) return send(res, 400, { error: 'Invalid ordering value.', code: 'invalid' });
        const now = new Date().toISOString(), item = { ...out, id: id || newId || crypto.randomUUID(), published: b.published === true, sortOrder, createdAt: current ? current.createdAt || now : now, updatedAt: now };
        await store.putItems(section, [item]); return send(res, id ? 200 : 201, item);
      }
      // The public page as it would look with unsaved changes. Validates like a save and stores nothing.
      if (url === '/api/preview') {
        const b = await body(req), [saved, items, media] = await load();
        if (b.section === undefined) return send(res, 200, assemble({ ...publishedProfile(saved), ...await checkProfile(b.data) }, items, media));
        if (!validSection(b.section)) return send(res, 404, { error: 'Unknown collection.', code: 'not_found' });
        const list = items[b.section], at = list.findIndex(i => i.id === b.id), item = { ...await checkItem(b.section, b.data, list[at] || {}), id: at < 0 ? 'preview' : b.id, published: true };
        if (at < 0) list.push(item); else list[at] = item;
        return send(res, 200, assemble(publishedProfile(saved), items, media));
      }
      if (url === '/api/profile') {
        const b = await body(req);
        if (!isPlainObject(b.profile) || typeof b.publish !== 'boolean') return send(res, 400, { error: 'Invalid profile payload.', code: 'invalid' });
        const profile = await checkProfile(b.profile);
        await store.saveProfile(profile, b.publish); return send(res, 200, { profile, published: b.publish });
      }
      if (mediaMatch && req.method === 'DELETE') {
        const id = mediaMatch[1], assets = await store.getMedia(), asset = assets.find(entry => entry.id === id);
        if (!UUID.test(id)) return send(res, 400, { error: 'Invalid media ID.', code: 'invalid' });
        if (!asset) return send(res, 404, { error: 'Media asset not found.', code: 'not_found' });
        const content = await store.getContent(), refs = [content.profileDraft, content.profilePublished].filter(Boolean).concat(...Object.values(await store.getAllItems()));
        if (JSON.stringify(refs).includes(id)) {
          return send(res, 409, { error: 'This asset is still used by portfolio content. Remove its references before deleting it.', code: 'media_in_use' });
        }
        await store.delMedia(id); return send(res, 200, { ok: true });
      }
      if (url !== '/api/content') return send(res, 404, { error: 'Not found', code: 'not_found' });
      const b = await body(req), out = {};
      for (const [f, max] of Object.entries(FIELDS)) {
        const v = b[f] === undefined ? '' : b[f];
        if (typeof v !== 'string' || v.length > max) return send(res, 400, { error: `Invalid ${f}.`, code: 'invalid' });
        if ((f === 'github' || f === 'linkedin') && v && !/^https:\/\/\S+$/.test(v)) return send(res, 400, { error: `${f} must be an https:// URL.`, code: 'invalid' });
        out[f] = cleanText(v, f === 'intro');
      }
      await store.setContent(out); return send(res, 200, out);
    } catch (e) {
      if (e instanceof ValidationError) return send(res, e.code === 'too_large' ? 413 : 400, { error: e.message, code: e.code, ...(e.field ? { field: e.field } : {}) });
      if (e.code === 'no_db') return send(res, 501, { error: 'Saving needs a database. Finish the Supabase step in START_HERE.md, then try again.', code: 'no_db' });
      console.error('API error:', e.message);
      return send(res, 502, { error: 'The storage service is unavailable right now. Check /api/health.', code: 'storage_down' });
    }
  };
}
module.exports = { createApp, SEC };
