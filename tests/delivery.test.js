'use strict';
// Message persistence and the alert state machine: stored first, sent at most once, every failure recorded and retryable.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http'), crypto = require('node:crypto');
const mock = require('./mock-supabase'), { boot } = require('./boot'), { idFor } = require('../lib/messages');
const KEY = 'service-role-test-key', DB = { SUPABASE_URL: 'http://127.0.0.1:3494', SUPABASE_SERVICE_ROLE_KEY: KEY };
let db, resend, answer, calls = [], sent = new Map(), app;
before(async () => {
  db = await mock(3494, KEY);
  resend = http.createServer((q, r) => { let d = ''; q.on('data', c => d += c); q.on('end', () => { calls.push(q.headers['idempotency-key']); const [status, body, h] = answer(); if (status === 200) { const k = q.headers['idempotency-key']; if (!sent.has(k)) sent.set(k, 'mail_' + sent.size); body.id = sent.get(k); } r.writeHead(status, { 'Content-Type': 'application/json', ...h }); r.end(JSON.stringify(body)); }); });
  await new Promise(r => resend.listen(3493, '127.0.0.1', r)); app = await boot({ ...DB, VERCEL: '1', RESEND_API_KEY: 're_test', RESEND_API_BASE: 'http://127.0.0.1:3493', CONTACT_TO_EMAIL: 'owner@example.com' });
});
after(() => { app.stop(); resend.close(); db.close(); });
let ip = 1; const say = (a, over = {}) => fetch(a.base + '/api/contact', { method: 'POST', headers: { 'x-forwarded-for': '10.1.0.' + ip++ }, body: JSON.stringify({ name: 'V', email: 'v@example.com', message: 'Hi', submissionId: crypto.randomUUID(), ...over }) }).then(async r => ({ status: r.status, data: await r.json() }));
const find = async (a, id) => (await a.call('/api/messages')).data.messages.find(m => m.id === id);

test('"Hi" is stored; sending the same submission again stores and announces nothing new', async () => {
  answer = () => [200, {}]; const submissionId = crypto.randomUUID(), first = await say(app, { submissionId, category: 'Question' }); assert.deepEqual([first.status, first.data], [200, { ok: true, stored: true, duplicate: false }]);
  const again = await say(app, { submissionId, message: 'changed' }); assert.equal(again.data.duplicate, true); const m = await find(app, idFor(submissionId)); assert.deepEqual([m.message, m.category, m.emailStatus, m.emailId, m.emailAttempts, m.submissionId], ['Hi', 'Question', 'sent', 'mail_0', 1, submissionId]);
  assert.equal((await app.call('/api/messages')).data.messages.length, 1); assert.equal(calls.length, 1); assert.equal((await app.call(`/api/messages/${m.id}/notify`, 'POST', {})).data.code, 'already_sent'); assert.equal(calls.length, 1);
});
test('each provider failure keeps the message, names the reason and can be retried', async () => {
  for (const [reason, tries, reply] of [['invalid_key', 1, [403, { name: 'invalid_api_key', message: 'API key is invalid' }]], ['invalid_key', 1, [401, { name: 'missing_api_key' }]], ['domain', 1, [403, { name: 'validation_error', message: 'The example.com domain is not verified.' }]], ['domain', 1, [403, { name: 'validation_error', message: 'You can only send testing emails to your own email address' }]], ['rate_limited', 2, [429, { name: 'rate_limit_exceeded' }, { 'retry-after': '0.05' }]], ['quota', 1, [429, { name: 'daily_quota_exceeded' }]], ['unavailable', 2, [500, { name: 'application_error' }]], ['rejected', 1, [422, { name: 'missing_required_field' }]]]) {
    calls = []; answer = () => reply; const submissionId = crypto.randomUUID(), r = await say(app, { submissionId }); assert.equal(r.data.stored, true); const m = await find(app, idFor(submissionId)); assert.deepEqual([m.message, m.emailStatus, m.emailError, m.emailId], ['Hi', 'failed', reason, ''], reason); assert.equal(calls.length, tries, reason); assert.equal(new Set(calls).size, 1);
    await app.call('/api/messages/' + m.id, 'PUT', { status: 'read' }); answer = () => [200, {}]; const retry = await app.call(`/api/messages/${m.id}/notify`, 'POST', {}); assert.equal(retry.data.emailStatus, 'sent'); const now = await find(app, m.id); assert.deepEqual([now.status, now.emailStatus, now.emailAttempts, now.emailError], ['read', 'sent', 2, '']);
  }
  assert.equal((await app.call(`/api/messages/${crypto.randomUUID()}/notify`, 'POST', {})).status, 404); assert.equal((await app.call(`/api/messages/${crypto.randomUUID()}/notify`, 'POST', {}, {})).status, 401);
});
test('messages survive a restart, then move into the table when the migration appears', async () => {
  const before = (await app.call('/api/messages')).data.messages; const second = await boot(DB); try { assert.deepEqual((await second.call('/api/messages')).data.messages, before); } finally { second.stop(); }
  db.tables.owner_messages = new Map(); const third = await boot(DB);
  try { assert.equal((await third.call('/api/health')).data.inbox, 'database'); assert.deepEqual((await third.call('/api/messages')).data.messages, before); assert.equal(db.tables.owner_messages.size, before.length); const kept = [...db.objects.keys()].filter(k => k.startsWith('portfolio-private/')); assert.equal(kept.length, before.length); assert.ok(kept.every(k => k.includes('/moved/')));
    const submissionId = crypto.randomUUID(); await say(third, { submissionId }); await say(third, { submissionId }); assert.equal(db.tables.owner_messages.size, before.length + 1); const id = idFor(submissionId); await third.call('/api/messages/' + id, 'PUT', { status: 'archived' }); assert.equal((await find(third, id)).status, 'archived'); assert.equal((await third.call('/api/messages/' + id, 'DELETE')).status, 200); assert.equal(await find(third, id), undefined);
  } finally { third.stop(); delete db.tables.owner_messages; }
});
test('only migration 003 applied: messages still arrive', async () => {
  const d = await mock(3492, KEY, { messagesTable: 'basic' }), a = await boot({ SUPABASE_URL: 'http://127.0.0.1:3492', SUPABASE_SERVICE_ROLE_KEY: KEY }); try { assert.equal((await say(a)).data.stored, true); assert.equal((await a.call('/api/health')).data.inbox, 'database-basic'); assert.equal((await a.call('/api/messages')).data.messages[0].message, 'Hi'); } finally { a.stop(); d.close(); }
});
test('every section: create, read, edit, publish, unpublish, delete; a repeated create adds nothing', async () => {
  const pub = async s => (await app.call('/api/content', 'GET', undefined, {})).data[s];
  for (const [s, field, extra] of [['projects', 'title', {}], ['certificates', 'title', {}], ['internships', 'role', {}], ['skills', 'name', {}], ['education', 'institution', {}], ['achievements', 'title', {}], ['socialLinks', 'label', { url: 'example.com' }]]) {
    const id = crypto.randomUUID(), body = { id, [field]: 'First', ...extra }; assert.equal((await app.call('/api/items/' + s, 'POST', body)).status, 201, s); await app.call('/api/items/' + s, 'POST', body); const stored = async () => (await app.call('/api/studio')).data.collections[s]; assert.equal((await stored()).length, 1, s); assert.equal((await pub(s)).length, 0);
    await app.call(`/api/items/${s}/${id}`, 'PUT', { [field]: 'Second', published: true }); assert.equal((await pub(s))[0][field], 'Second'); await app.call(`/api/items/${s}/${id}`, 'PUT', { published: false }); assert.equal((await pub(s)).length, 0); assert.equal((await stored())[0][field], 'Second'); assert.equal((await app.call(`/api/items/${s}/${id}`, 'DELETE')).status, 200); assert.equal((await stored()).length, 0);
  }
});
test('wrong methods get 405 with the allowed ones; parallel password guesses cannot pass the limit', async () => {
  for (const [m, u, allow] of [['GET', '/api/contact', 'POST'], ['POST', '/api/studio', 'GET'], ['GET', '/api/items/projects', 'POST'], ['POST', '/api/messages', 'GET']]) { const r = await app.call(u, m, m === 'GET' ? undefined : {}); assert.equal(r.status, 405, u); assert.equal(r.headers.get('allow'), allow); }
  const seen = []; for (let i = 0; i < 8; i++) seen.push((await fetch(app.base + '/api/login', { method: 'POST', headers: { 'x-forwarded-for': '10.9.9.9' }, body: '{"password":"x"}' })).status); assert.deepEqual(seen, [401, 401, 401, 401, 401, 429, 429, 429]);
});
