'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');
const mock = require('./mock-supabase');
const PW = process.env.TEST_OWNER_PASSWORD || 'throwaway-test-password', KEY = 'service-role-test-key', MP = 3298, AP = 3299, B = `http://127.0.0.1:${AP}`;
let db, app;
const env = () => ({ ...process.env, PORT: AP, SUPABASE_URL: `http://127.0.0.1:${MP}`, SUPABASE_SERVICE_ROLE_KEY: KEY, OWNER_PASSWORD: PW, SESSION_SECRET: 'y'.repeat(40), NODE_ENV: 'test' });
async function boot() { app = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: env() }); await new Promise(r => app.stdout.once('data', r)); }
const post = (u, b, h = {}, m = 'POST') => fetch(B + u, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) });
before(async () => { db = await mock(MP, KEY); await boot(); });
after(() => { app.kill(); db.close(); });
let cookie, csrf;
test('health reports supabase storage reachable', async () => {
  const h = await (await fetch(B + '/api/health')).json(); assert.equal(h.ok, true); assert.equal(h.storage, 'supabase'); assert.equal(h.storageReachable, true);
  assert.ok(!JSON.stringify(h).includes(KEY) && !JSON.stringify(h).includes(PW));
});
test('public content readable without login; anonymous cannot write', async () => {
  assert.equal((await fetch(B + '/api/content')).status, 200);
  assert.equal((await post('/api/content', { department: 'x' }, {}, 'PUT')).status, 401);
});
test('wrong password rejected; correct password signs in', async () => {
  assert.equal((await post('/api/login', { password: 'nope' })).status, 401);
  const r = await post('/api/login', { password: PW }); assert.equal(r.status, 200);
  cookie = r.headers.get('set-cookie').split(';')[0]; csrf = (await r.json()).csrf;
  assert.match(r.headers.get('set-cookie'), /HttpOnly/);
});
test('owner saves content; it persists in the database across a full server restart; session survives too', async () => {
  const s = await post('/api/content', { department: 'Computer Science', intro: 'Hello' }, { cookie, 'x-csrf-token': csrf }, 'PUT'); assert.equal(s.status, 200);
  app.kill(); await new Promise(r => setTimeout(r, 300)); await boot();
  assert.equal((await (await fetch(B + '/api/content')).json()).department, 'Computer Science');
  const me = await (await fetch(B + '/api/me', { headers: { cookie } })).json(); assert.equal(me.authenticated, true);
  assert.equal((await post('/api/content', { department: 'x' }, { cookie }, 'PUT')).status, 403);   // no CSRF token
});
test('Supabase CMS collections preserve drafts, publishing, ordering, and CRUD', async () => {
  const anonymous = await fetch(B + '/api/studio'); assert.equal(anonymous.status, 401);
  const draftResponse = await post('/api/items/skills', { name: 'TypeScript', category: 'Development', level: 'Advanced' }, { cookie, 'x-csrf-token': csrf });
  assert.equal(draftResponse.status, 201); const draft = await draftResponse.json();
  assert.equal((await (await fetch(B + '/api/content')).json()).skills.length, 0);
  const studio = await fetch(B + '/api/studio', { headers: { cookie } }); assert.equal((await studio.json()).collections.skills[0].name, 'TypeScript');
  const updated = await post(`/api/items/skills/${draft.id}`, { name: 'TypeScript', category: 'Development', level: 'Advanced', published: true, sortOrder: 3 }, { cookie, 'x-csrf-token': csrf }, 'PUT');
  assert.equal(updated.status, 200);
  const published = await (await fetch(B + '/api/content')).json(); assert.equal(published.skills[0].name, 'TypeScript'); assert.equal(published.skills[0].sortOrder, 3);
  assert.equal((await post(`/api/items/skills/${draft.id}`, {}, { cookie, 'x-csrf-token': csrf }, 'DELETE')).status, 200);
});
test('Supabase asset uploads are server authenticated and removable', async () => {
  const data = Buffer.from('%PDF-1.7\nCMS test');
  const upload = await fetch(B + '/api/upload', { method: 'POST', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/pdf', 'x-file-name': 'cms-test.pdf' }, body: data });
  assert.equal(upload.status, 201); const asset = await upload.json();
  const publicFile = await fetch(asset.url); assert.equal(publicFile.status, 200);
  assert.equal((await post(`/api/media/${asset.id}`, {}, { cookie, 'x-csrf-token': csrf }, 'DELETE')).status, 200);
  assert.equal((await fetch(asset.url)).status, 404);
});
test('logout invalidates the session server-side (cookie replay fails)', async () => {
  assert.equal((await post('/api/logout', {}, { cookie, 'x-csrf-token': csrf })).status, 200);
  assert.equal((await (await fetch(B + '/api/me', { headers: { cookie } })).json()).authenticated, false);
  const w = await post('/api/content', { department: 'hack' }, { cookie, 'x-csrf-token': csrf }, 'PUT'); assert.equal(w.status, 401);
  assert.equal((await (await fetch(B + '/api/content')).json()).department, 'Computer Science');
});
test('rate limit is stored in the database and enforced', async () => {
  for (let i = 0; i < 5; i++) await post('/api/login', { password: 'bad' + i });   // a successful login earlier reset the counter
  assert.equal((await post('/api/login', { password: PW })).status, 429);
});
test('storage outage gives an accurate error and health says why', async () => {
  db.close(); await new Promise(r => setTimeout(r, 200));
  const c = await fetch(B + '/api/content'); assert.equal(c.status, 502); assert.equal((await c.json()).code, 'storage_down');
  const h = await fetch(B + '/api/health'); assert.equal(h.status, 503); const j = await h.json(); assert.equal(j.storageReachable, false);
});

// ---- Vercel "no database yet" mode: sign-in works with only OWNER_PASSWORD + SESSION_SECRET ----
const { test: t2, before: b2, after: a2 } = require('node:test');
t2('stateless mode (Vercel without Supabase): login works, saving is refused honestly, tampered cookies fail', async () => {
  const P = 3297, U = `http://127.0.0.1:${P}`;
  const p = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: P, VERCEL: '1', SUPABASE_URL: '', OWNER_PASSWORD: PW, SESSION_SECRET: 'z'.repeat(40) } });
  await new Promise(r => p.stdout.once('data', r));
  try {
    const h = await (await fetch(U + '/api/health')).json(); assert.equal(h.ok, true); assert.equal(h.storage, 'stateless'); assert.ok(h.warnings.length);
    const bad = await fetch(U + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'wrong' }) }); assert.equal(bad.status, 401);
    const ok = await fetch(U + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PW }) }); assert.equal(ok.status, 200);
    const sc = ok.headers.get('set-cookie'); assert.match(sc, /Secure/); const cookie = sc.split(';')[0]; const { csrf } = await ok.json();
    assert.equal((await (await fetch(U + '/api/me', { headers: { cookie } })).json()).authenticated, true);
    const put = await fetch(U + '/api/content', { method: 'PUT', headers: { 'Content-Type': 'application/json', cookie, 'x-csrf-token': csrf }, body: JSON.stringify({ department: 'x' }) });
    assert.equal(put.status, 501); assert.equal((await put.json()).code, 'no_db');
    const forged = cookie.replace(/\.[^.]+$/, '.AAAA'); assert.equal((await (await fetch(U + '/api/me', { headers: { cookie: forged } })).json()).authenticated, false);
    const forged2 = 'sid=' + Buffer.from(JSON.stringify({ csrf: 'x', exp: Date.now() + 1e6 })).toString('base64url') + '.AAAA';
    assert.equal((await (await fetch(U + '/api/me', { headers: { cookie: forged2 } })).json()).authenticated, false);
  } finally { p.kill(); }
});
