'use strict';
// Runs the real serverless entry behind the routing rules in vercel.json, with mocked Supabase and Resend.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const mock = require('./mock-supabase');
const ROOT = path.join(__dirname, '..'), config = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const PW = 'throwaway-test-password', KEY = 'service-role-test-key', MP = 3398, AP = 3399, RP = 3397, B = `http://127.0.0.1:${AP}`;
Object.assign(process.env, { VERCEL: '1', SUPABASE_URL: `http://127.0.0.1:${MP}`, SUPABASE_SERVICE_ROLE_KEY: KEY, OWNER_PASSWORD: PW, SESSION_SECRET: 'v'.repeat(40), RESEND_API_KEY: 're_test_key', RESEND_API_BASE: `http://127.0.0.1:${RP}`, CONTACT_TO_EMAIL: 'owner@example.com' });
delete process.env.OWNER_PASSWORD_HASH;

// Vercel's documented order: files under api/ first (a bracket name matches one segment), then rewrites.
function route(url) {
  const u = new URL(url, 'http://x'), segs = u.pathname.slice(5).split('/').filter(Boolean);
  if (segs.length === 1 && fs.existsSync(path.join(ROOT, 'api', segs[0] + '.js'))) return url;
  for (const r of config.rewrites) {
    const m = new RegExp('^' + r.source + '$').exec(u.pathname); if (!m) continue;
    const d = new URL(r.destination.replace('$1', encodeURIComponent(m[1] || '')), 'http://x');
    for (const [k, v] of u.searchParams) d.searchParams.append(k, v);
    assert.ok(fs.existsSync(path.join(ROOT, d.pathname.slice(1) + '.js')), 'rewrite target exists'); return d.pathname + d.search;
  }
  return null;
}
let db, app, resend, mails = [], resendMode = 'ok', keepOriginalUrl = false, h = {}, ip = 1;
before(async () => {
  db = await mock(MP, KEY);
  resend = http.createServer((req, res) => { let d = ''; req.on('data', c => d += c); req.on('end', () => {
    if (resendMode === 'error') { res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end('{"name":"validation_error"}'); }
    if (resendMode === 'noid') { res.writeHead(200); return res.end('{}'); }
    mails.push({ auth: req.headers.authorization, ...JSON.parse(d) }); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"id":"mail_1"}');
  }); });
  await new Promise(r => resend.listen(RP, '127.0.0.1', r));
  const handler = require('../api/index.js');
  app = http.createServer((req, res) => { const to = route(req.url); if (!to) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('The page could not be found'); } if (!keepOriginalUrl) req.url = to; handler(req, res); });
  await new Promise(r => app.listen(AP, '127.0.0.1', r));
  const r = await call('/api/login', 'POST', { password: PW }); assert.equal(r.status, 200);
  h = { cookie: r.headers.get('set-cookie').split(';')[0], 'x-csrf-token': r.data.csrf };
});
after(() => { app.close(); resend.close(); db.close(); });
async function call(u, method = 'GET', b, headers = h) {
  const r = await fetch(B + u, { method, redirect: 'manual', headers: { ...(b === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, body: b === undefined ? undefined : typeof b === 'string' ? b : JSON.stringify(b) });
  const t = await r.text(); let data; try { data = JSON.parse(t); } catch { data = t; } return { status: r.status, headers: r.headers, data };
}
const publicContent = async () => (await call('/api/content', 'GET', undefined, {})).data;

test('every API path depth reaches the function and answers with JSON', async () => {
  const id = '00000000-0000-4000-8000-000000000000';
  for (const original of [false, true]) {
    keepOriginalUrl = original;
    for (const [m, u] of [['GET', '/api/health'], ['GET', '/api/content'], ['POST', '/api/items/socialLinks'], ['PUT', `/api/items/socialLinks/${id}`], ['DELETE', `/api/media/${id}`], ['GET', `/api/media/file/${id}`], ['PUT', '/api/reorder/projects'], ['POST', '/api/upload/sign']]) {
      const r = await call(u, m, m === 'GET' ? undefined : {}, {}); assert.match(r.headers.get('content-type'), /application\/json/, `${m} ${u}`); assert.equal(typeof r.data, 'object');
      if (m !== 'GET') assert.equal(r.status, 401, `${m} ${u}`);
    }
  }
  keepOriginalUrl = false;
});
test('vercel.json sends the same security policy as the server', () => {
  const { SEC } = require('../lib/app'), sent = Object.fromEntries(config.headers[0].headers.map(x => [x.key, x.value]));
  for (const [k, v] of Object.entries(SEC)) assert.equal(sent[k], v, k);
});
test('social link: add, publish, edit, unpublish, remove', async () => {
  const made = await call('/api/items/socialLinks', 'POST', { label: 'O\'Brien "dev" 🚀', url: 'leetcode.com/u/me?a=1&b="x"', published: true }, h);
  assert.equal(made.status, 201); assert.equal(made.data.url, 'https://leetcode.com/u/me?a=1&b=%22x%22');
  assert.deepEqual((await publicContent()).socialLinks.map(x => [x.label, x.url]), [['O\'Brien "dev" 🚀', made.data.url]]);
  const u = `/api/items/socialLinks/${made.data.id}`;
  assert.equal((await call(u, 'PUT', { label: 'LeetCode', published: true })).data.url, made.data.url);
  const bad = await call(u, 'PUT', { url: 'javascript:alert(1)', published: true }); assert.equal(bad.status, 400); assert.equal(bad.data.field, 'url'); assert.match(bad.data.error, /not allowed/);
  assert.equal((await publicContent()).socialLinks[0].label, 'LeetCode');
  await call(u, 'PUT', { published: false }); assert.equal((await publicContent()).socialLinks.length, 0);
  assert.equal((await call(u, 'DELETE')).status, 200); assert.equal((await call(u, 'PUT', { label: 'x' })).status, 404);
});
test('malformed JSON is refused with a clear message and leaves content untouched', async () => {
  const before = await publicContent();
  for (const raw of ['{"label": "x",}', '{', 'null', '[]', '"x"']) for (const u of ['/api/items/socialLinks', '/api/profile', '/api/reorder/projects']) {
    const r = await call(u, u.includes('reorder') ? 'PUT' : 'POST', raw); assert.equal(r.status, 400, raw + u); assert.equal(r.data.code, 'invalid_json'); assert.match(r.data.error, /nothing was changed/);
  }
  assert.equal((await call('/api/items/skills', 'POST', { name: 'x'.repeat(200000) })).status, 413);
  assert.deepEqual(await publicContent(), before);
});
test('profile and resume are saved independently; drafts never leak', async () => {
  assert.equal((await call('/api/profile', 'POST', { profile: { headline: 'Live', github: 'github.com/me' }, publish: true })).data.profile.github, 'https://github.com/me');
  await call('/api/profile', 'POST', { profile: { headline: 'Draft only' }, publish: false });
  await call('/api/profile', 'POST', { profile: { resumeTitle: 'CV 2026' }, publish: true });
  const c = await publicContent(); assert.equal(c.headline, 'Live'); assert.equal(c.resumeTitle, 'CV 2026'); assert.equal(c.github, 'https://github.com/me'); assert.ok(!JSON.stringify(c).includes('Draft only'));
  const s = (await call('/api/studio')).data; assert.equal(s.profile.headline, 'Draft only'); assert.equal(s.profile.resumeTitle, 'CV 2026'); assert.equal(s.profileHasDraft, true);
});
test('certificate: upload, publish, preview data, download name, reorder', async () => {
  const up = await fetch(B + '/api/upload', { method: 'POST', headers: { ...h, 'content-type': 'application/pdf', 'x-file-name': encodeURIComponent('My "cert" ✓.pdf') }, body: '%PDF-1.7 test' }); assert.equal(up.status, 201); const asset = await up.json();
  const a = (await call('/api/items/certificates', 'POST', { title: 'A', mediaId: asset.id, published: true })).data, b = (await call('/api/items/certificates', 'POST', { title: 'B', published: true })).data;
  assert.deepEqual([a.sortOrder, b.sortOrder], [0, 1]);
  const pub = (await publicContent()).certificates; assert.equal(pub[0].document.mimeType, 'application/pdf'); assert.equal(pub[1].document, null); assert.equal(pub[0].document.objectPath, undefined);
  const dl = await call(asset.url + '?download=1', 'GET', undefined, {}); assert.equal(dl.status, 200); assert.equal(dl.data, '%PDF-1.7 test');
  assert.equal(dl.headers.get('content-disposition'), "attachment; filename=\"My _cert_ _.pdf\"; filename*=UTF-8''My%20%22cert%22%20%E2%9C%93.pdf");
  assert.equal((await call('/api/reorder/certificates', 'PUT', { ids: [b.id, a.id] })).status, 200);
  assert.deepEqual((await publicContent()).certificates.map(x => x.title), ['B', 'A']);
  assert.equal((await call('/api/reorder/certificates', 'PUT', { ids: [b.id] })).status, 409);
  assert.equal((await call(`/api/media/${asset.id}`, 'DELETE')).status, 409);
});
test('large files: signed upload, verification, redirect; fake content is refused and removed', async () => {
  const size = 5 * 1024 * 1024, bytes = Buffer.alloc(size, 32); bytes.write('%PDF-1.7');
  const sign = async s => (await call('/api/upload/sign', 'POST', { mimeType: 'application/pdf', size: s })).data;
  const s = await sign(size); assert.equal(s.direct, true); assert.ok(!JSON.stringify(s).includes(KEY));
  assert.equal((await fetch(s.uploadUrl, { method: 'PUT', body: bytes })).status, 200);
  const done = await call('/api/upload/complete', 'POST', { id: s.id, mimeType: 'application/pdf', filename: 'big.pdf' }); assert.equal(done.status, 201); assert.equal(done.data.size, size);
  assert.equal((await call('/api/upload/complete', 'POST', { id: s.id, mimeType: 'application/pdf' })).status, 409);
  assert.equal((await call(done.data.url, 'GET', undefined, {})).status, 404); const r = await call(done.data.url); assert.equal(r.status, 302); assert.equal((await fetch(r.headers.get('location'))).status, 200);
  const f = await sign(100); await fetch(f.uploadUrl, { method: 'PUT', body: '<script>alert(1)</script>' });
  assert.equal((await call('/api/upload/complete', 'POST', { id: f.id, mimeType: 'application/pdf' })).data.code, 'invalid_file');
  assert.equal((await fetch(`http://127.0.0.1:${MP}/storage/v1/object/public/portfolio-public/${f.id}.pdf`)).status, 404);
  assert.equal((await call('/api/upload/sign', 'POST', { mimeType: 'application/pdf', size: 16 * 1024 * 1024 })).status, 413);
  assert.equal((await call('/api/upload/sign', 'POST', { mimeType: 'text/html', size: 10 })).status, 400);
});
const contact = (over = {}) => call('/api/contact', 'POST', { name: 'Visitor', email: 'visitor@example.com', message: 'Hello, I would like to talk.', ...over }, { 'x-forwarded-for': `10.0.0.${ip}` });
test('contact: stored first, notified only after the provider confirms', async () => {
  const ok = await contact({ subject: 'Project idea', message: 'Hello, I would like to talk. ' + 'x'.repeat(900) }); assert.deepEqual(ok.data, { ok: true, stored: true, duplicate: false }); assert.equal(mails.length, 1);
  assert.equal(mails[0].subject, 'NEW PORTFOLIO MESSAGE — CP'); assert.match(mails[0].text, /Subject: Project idea/); assert.match(mails[0].text, /\/#inbox/); assert.ok(mails[0].text.length < 1000);
  assert.deepEqual([mails[0].to, mails[0].reply_to, mails[0].auth], [['owner@example.com'], 'visitor@example.com', 'Bearer re_test_key']); assert.match(mails[0].text, /Hello, I would like/);
  for (const mode of ['error', 'noid']) { resendMode = mode; const r = await contact(); assert.deepEqual(r.data, { ok: true, stored: true, duplicate: false }); assert.equal((await call('/api/messages')).data.messages[0].emailStatus, 'failed'); assert.ok(!JSON.stringify(r.data).includes('re_test')); }
  resendMode = 'ok';
});
test('contact: validation, honeypot, origin and rate limit', async () => {
  ip = 2; mails = [];
  assert.equal((await contact({ email: 'x' })).data.field, 'email'); assert.equal((await contact({ message: '' })).data.field, 'message'); assert.equal((await contact({ company: 'bot' })).status, 400);
  assert.equal((await call('/api/contact', 'POST', {}, { origin: 'https://evil.example' })).status, 403); assert.equal(mails.length, 0);
  for (let i = 0; i < 5; i++) assert.equal((await contact()).status, 200);
  const limited = await contact(); assert.equal(limited.status, 429); assert.ok(Number(limited.headers.get('retry-after')) > 0); assert.equal(mails.length, 5);
});
test('contact without a provider key keeps the message and claims no email', async () => {
  const { createApp } = require('../lib/app'), handle = createApp({ ...process.env, RESEND_API_KEY: '' }), s = http.createServer(handle); await new Promise(r => s.listen(0, '127.0.0.1', r));
  try { const U = `http://127.0.0.1:${s.address().port}`, r = await fetch(U + '/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'V', email: 'v@example.com', message: 'Hello, I would like to talk.' }) });
    assert.deepEqual(await r.json(), { ok: true, stored: true, duplicate: false }); assert.equal((await call('/api/messages')).data.messages.find(m => m.email === 'v@example.com').emailStatus, 'off');
  } finally { s.close(); s.closeAllConnections(); }
});
test('a damaged local content file is never overwritten', async () => {
  const os = require('node:os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-bad-')), f = path.join(dir, 'content.json'); fs.writeFileSync(f, '{"items": {broken');
  const store = require('../lib/store')({ DATA_DIR: dir }); await assert.rejects(store.putItems('skills', [{ id: '1', sortOrder: 0 }]), /not valid JSON/); await assert.rejects(store.saveProfile({ headline: 'x' }, true));
  assert.equal(fs.readFileSync(f, 'utf8'), '{"items": {broken'); fs.rmSync(dir, { recursive: true });
});
