'use strict';
// Contact inbox in each place messages can live, plus the fields added for projects, internships, links and the resume.
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const mock = require('./mock-supabase'), { createApp } = require('../lib/app');
const PW = 'throwaway-test-password', KEY = 'service-role-test-key';
async function boot(env) {
  const s = http.createServer(createApp({ OWNER_PASSWORD: PW, SESSION_SECRET: 'm'.repeat(40), NODE_ENV: 'test', ...env })); await new Promise(r => s.listen(0, '127.0.0.1', r));
  const B = `http://127.0.0.1:${s.address().port}`, h = {};
  const call = async (u, method = 'GET', b, headers = h) => { const r = await fetch(B + u, { method, headers, body: b && JSON.stringify(b) }); return { status: r.status, data: await r.json(), headers: r.headers }; };
  const r = await call('/api/login', 'POST', { password: PW }); h.cookie = r.headers.get('set-cookie').split(';')[0]; h['x-csrf-token'] = r.data.csrf;
  return { call, stop() { s.close(); s.closeAllConnections(); } };
}
const send = (app, n) => app.call('/api/contact', 'POST', { name: 'Visitor ' + n, email: 'v@example.com', subject: 'Subject ' + n, message: 'Hello "there" 🚀 தமிழ் number ' + n }, {});
async function journey(app) {
  for (const n of [1, 2]) { const r = await send(app, n); assert.deepEqual(r.data, { ok: true, stored: true, notified: false }); await new Promise(r => setTimeout(r, 5)); }
  const { messages } = (await app.call('/api/messages')).data; assert.deepEqual(messages.map(m => [m.name, m.status]), [['Visitor 2', 'new'], ['Visitor 1', 'new']]); assert.equal(messages[1].message, 'Hello "there" 🚀 தமிழ் number 1');
  const id = messages[0].id, unread = async () => (await app.call('/api/messages/unread')).data.unread; assert.equal(await unread(), 2);
  for (const [status, n] of [['read', 1], ['read', 1], ['archived', 1], ['new', 2], ['read', 1]]) { assert.equal((await app.call('/api/messages/' + id, 'PUT', { status })).status, 200); assert.equal(await unread(), n); }
  assert.equal((await app.call('/api/messages/' + id, 'PUT', { status: 'x' })).status, 400); assert.equal((await app.call('/api/messages/nope', 'DELETE')).status, 400);
  assert.equal((await app.call('/api/messages/' + id, 'DELETE')).status, 200); assert.equal((await app.call('/api/messages/' + id, 'DELETE')).status, 404); assert.equal((await app.call('/api/messages')).data.messages.length, 1);
  for (const [u, m] of [['/api/messages', 'GET'], ['/api/messages/unread', 'GET'], ['/api/messages/' + messages[1].id, 'PUT'], ['/api/messages/' + messages[1].id, 'DELETE']]) assert.equal((await app.call(u, m, m === 'PUT' ? { status: 'read' } : undefined, {})).status, 401, u);
  assert.ok(!JSON.stringify((await app.call('/api/content', 'GET', undefined, {})).data).includes('Visitor 1'));
}
test('inbox on local files', async () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-msg-')), app = await boot({ DATA_DIR: dir }); try { await journey(app); assert.equal((await app.call('/api/health')).data.inbox, 'file'); } finally { app.stop(); fs.rmSync(dir, { recursive: true }); } });
test('inbox in private storage while the messages table does not exist', async () => {
  const db = await mock(3498, KEY), app = await boot({ SUPABASE_URL: 'http://127.0.0.1:3498', SUPABASE_SERVICE_ROLE_KEY: KEY });
  try { assert.equal((await app.call('/api/health')).data.inbox, 'private-storage'); await journey(app); assert.equal(db.lastBucket.public, false); const { id } = (await app.call('/api/messages')).data.messages[0]; assert.ok(!(await fetch(`http://127.0.0.1:3498/storage/v1/object/public/portfolio-private/new/${id}.json`)).ok); } finally { app.stop(); db.close(); }
});
test('inbox in the database table once migration 003 is applied', async () => {
  const db = await mock(3497, KEY, { messagesTable: true }), app = await boot({ SUPABASE_URL: 'http://127.0.0.1:3497', SUPABASE_SERVICE_ROLE_KEY: KEY });
  try { assert.equal((await app.call('/api/health')).data.inbox, 'database'); assert.equal(db.lastBucket, undefined); await journey(app); } finally { app.stop(); db.close(); }
});
test('nothing is reported as sent when storage and email both fail', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-msg-')), app = await boot({ DATA_DIR: dir });
  try { fs.writeFileSync(path.join(dir, 'messages.json'), '{broken'); const r = await send(app, 1); assert.equal(r.status, 502); assert.equal(r.data.code, 'delivery_failed'); assert.equal(fs.readFileSync(path.join(dir, 'messages.json'), 'utf8'), '{broken'); } finally { app.stop(); fs.rmSync(dir, { recursive: true }); }
});
test('new fields, inactive links and an unpublished resume', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-msg-')), app = await boot({ DATA_DIR: dir }), pub = async () => (await app.call('/api/content', 'GET', undefined, {})).data;
  try {
    const add = async (s, b) => { const r = await app.call('/api/items/' + s, 'POST', { ...b, published: true }); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data; };
    const p = await add('projects', { title: 'P', category: 'AI', status: 'Completed', featured: true }); assert.equal(p.featured, true); assert.equal((await app.call('/api/items/projects/' + p.id, 'PUT', { published: false })).data.featured, true); assert.equal((await pub()).projects.length, 0);
    assert.equal((await app.call('/api/items/projects', 'POST', { title: 'P', featured: 'yes' })).status, 400);
    const link = await add('socialLinks', { label: 'L', url: 'leetcode.com/u/x' }); assert.equal(link.active, true); await app.call('/api/items/socialLinks/' + link.id, 'PUT', { active: false }); assert.equal((await pub()).socialLinks.length, 0);
    await add('certificates', { title: 'C', credentialId: 'AB-12' }); assert.equal((await pub()).certificates[0].credentialId, 'AB-12');
    await add('internships', { role: 'R', title: 'T', current: true, skills: 'C, Python', logo: 'https://example.com/l.png' }); const i = (await pub()).internships[0]; assert.deepEqual([i.current, i.title, i.skills], [true, 'T', 'C, Python']);
    await app.call('/api/profile', 'POST', { profile: { resumeUrl: 'https://example.com/cv.pdf', resumeTitle: 'CV' }, publish: true }); assert.ok((await pub()).resume);
    await app.call('/api/profile', 'POST', { profile: { resumeHidden: 'yes' }, publish: true }); const c = await pub(); assert.equal(c.resume, null); assert.ok(!JSON.stringify(c).includes('cv.pdf')); assert.equal((await app.call('/api/studio')).data.profile.resumeTitle, 'CV');
    assert.equal(c.contactText, "Let's collaborate."); await app.call('/api/profile', 'POST', { profile: { contactText: 'Say hello' }, publish: true }); assert.equal((await pub()).contactText, 'Say hello');
  } finally { app.stop(); fs.rmSync(dir, { recursive: true }); }
});
