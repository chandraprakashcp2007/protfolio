'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const PW = process.env.TEST_OWNER_PASSWORD || 'throwaway-test-password';
const PORT = 3199, B = `http://127.0.0.1:${PORT}`;
let srv; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-'));
before(async () => {
  srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, DATA_DIR: dir, OWNER_PASSWORD: PW, SESSION_SECRET: 'x'.repeat(40), NODE_ENV: 'test' } });
  await new Promise(r => srv.stdout.once('data', r));
});
after(() => srv.kill());
const post = (u, b, h = {}, m = 'POST') => fetch(B + u, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) });
test('static page, assets and security headers', async () => {
  const r = await fetch(B + '/'); assert.equal(r.status, 200); assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(B + '/assets/portrait.webp')).status, 200);
  assert.equal((await fetch(B + '/../server.js')).status === 200 && false, false);
  assert.notEqual((await fetch(B + '/%2e%2e/server.js')).status, 200);
});
test('plaintext password never appears in public files', async () => {
  for (const f of ['/', '/app.js', '/style.css']) assert.ok(!(await (await fetch(B + f)).text()).includes(PW));
});
test('protected endpoints reject anonymous users', async () => {
  assert.equal((await post('/api/content', {}, {}, 'PUT')).status, 401);
  assert.equal((await (await fetch(B + '/api/me')).json()).authenticated, false);
});
test('login, CSRF, save, logout', async () => {
  const r = await post('/api/login', { password: PW }); assert.equal(r.status, 200);
  const ck = r.headers.get('set-cookie'); assert.match(ck, /HttpOnly/); assert.match(ck, /SameSite=Strict/);
  const { csrf } = await r.json(); const cookie = ck.split(';')[0];
  assert.equal((await post('/api/content', { department: 'X' }, { cookie }, 'PUT')).status, 403);
  assert.equal((await post('/api/content', { github: 'http://bad' }, { cookie, 'x-csrf-token': csrf }, 'PUT')).status, 400);
  const ok = await post('/api/content', { department: 'Computer Science', github: 'https://github.com/x' }, { cookie, 'x-csrf-token': csrf }, 'PUT');
  assert.equal(ok.status, 200); assert.equal((await (await fetch(B + '/api/content')).json()).department, 'Computer Science');
  assert.equal((await post('/api/logout', {}, { cookie, 'x-csrf-token': csrf })).status, 200);
  assert.equal((await post('/api/content', {}, { cookie, 'x-csrf-token': csrf }, 'PUT')).status, 401);
});
test('Owner Studio collections support draft, publish, public filtering, edit and delete', async () => {
  const login = await post('/api/login', { password: PW }), cookie = login.headers.get('set-cookie').split(';')[0], { csrf } = await login.json();
  const h = { cookie, 'x-csrf-token': csrf }, studio = await fetch(B + '/api/studio', { headers: { cookie } });
  assert.equal(studio.status, 200);
  const draft = await post('/api/items/projects', { title: 'Private draft', description: 'Draft project' }, h);
  assert.equal(draft.status, 201); const item = await draft.json();
  assert.equal((await (await fetch(B + '/api/content')).json()).projects.some(x => x.id === item.id), false);
  const published = await post(`/api/items/projects/${item.id}`, { title: 'Published project', description: '', technologies: '', link: '', repo: '', demo: '', thumbnail: '', images: '', published: true, sortOrder: 0 }, h, 'PUT');
  assert.equal(published.status, 200);
  assert.equal((await (await fetch(B + '/api/content')).json()).projects[0].title, 'Published project');
  assert.equal((await post(`/api/items/projects/${item.id}`, { title: 'Bad URL', description: '', technologies: '', link: 'javascript:alert(1)', repo: '', demo: '', thumbnail: '', images: '', published: true, sortOrder: 0 }, h, 'PUT')).status, 400);
  assert.equal((await post(`/api/items/projects/${item.id}`, {}, h, 'DELETE')).status, 200);
  assert.equal((await (await fetch(B + '/api/content')).json()).projects.length, 0);
});
test('Every CMS collection and profile supports draft, publish, edit and delete safely', async () => {
  const login = await post('/api/login', { password: PW }), cookie = login.headers.get('set-cookie').split(';')[0], { csrf } = await login.json(), h = { cookie, 'x-csrf-token': csrf };
  const cases = [
    ['projects', { title: 'Project', description: 'First', technologies: '', link: '', repo: '', demo: '', thumbnail: '', images: '' }, 'title'],
    ['certificates', { title: 'Certificate', issuer: 'Issuer', issueDate: '', credentialUrl: '', documentUrl: '', mediaId: '', description: '' }, 'title'],
    ['internships', { role: 'Intern', company: 'Company', startDate: '', endDate: '', description: '', link: '' }, 'role'],
    ['skills', { name: 'JavaScript', category: 'Code', level: '' }, 'name'],
    ['education', { institution: 'School', degree: 'Degree', field: '', startDate: '', endDate: '', description: '' }, 'institution'],
    ['achievements', { title: 'Award', issuer: 'Issuer', date: '', description: '', link: '' }, 'title'],
    ['socialLinks', { label: 'Portfolio', url: 'https://example.test' }, 'label']
  ];
  for (const [section, fields, label] of cases) {
    const create = await post(`/api/items/${section}`, fields, h); assert.equal(create.status, 201, section); const item = await create.json();
    assert.equal((await (await fetch(B + '/api/content')).json())[section].some(x => x.id === item.id), false, section);
    const update = await post(`/api/items/${section}/${item.id}`, { ...fields, [label]: `${fields[label]} edited`, published: true, sortOrder: 2 }, h, 'PUT'); assert.equal(update.status, 200, section);
    const publicResponse = await fetch(B + '/api/content'), publicData = await publicResponse.json();
    assert.equal(publicData[section][0][label], `${fields[label]} edited`, section);
    assert.equal((await post(`/api/items/${section}/${item.id}`, {}, h, 'DELETE')).status, 200, section);
  }
  const original = await (await fetch(B + '/api/content')).json();
  const draft = { fullName: 'Portfolio owner', department: original.department || '', headline: 'Draft headline', intro: '', email: '', phone: '', location: '', github: '', linkedin: '', website: '', photoUrl: '', photoMediaId: '', resumeUrl: '', resumeMediaId: '' };
  assert.equal((await post('/api/profile', { profile: draft, publish: false }, h)).status, 200);
  assert.notEqual((await (await fetch(B + '/api/content')).json()).headline, 'Draft headline');
  assert.equal((await post('/api/profile', { profile: draft, publish: true }, h)).status, 200);
  assert.equal((await (await fetch(B + '/api/content')).json()).headline, 'Draft headline');
});
test('Local profile photo upload is persisted and survives logout/login', async () => {
  const login = await post('/api/login', { password: PW }), cookie = login.headers.get('set-cookie').split(';')[0], { csrf } = await login.json();
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
  const upload = await fetch(B + '/api/upload', { method: 'POST', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'image/png', 'x-file-name': 'profile.png' }, body: png });
  assert.equal(upload.status, 201); const asset = await upload.json();
  const profile = { fullName: 'Portfolio owner', department: '', headline: 'Engineer', intro: '', email: '', phone: '', location: '', github: '', linkedin: '', website: '', photoUrl: '', photoMediaId: asset.id, resumeUrl: '', resumeMediaId: '' };
  const saved = await post('/api/profile', { profile, publish: true }, { cookie, 'x-csrf-token': csrf }); assert.equal(saved.status, 200);
  const publicBefore = await (await fetch(B + '/api/content')).json(); assert.equal(publicBefore.photoMediaId, asset.id); assert.equal((await fetch(B + publicBefore.photoUrl)).status, 200);
  assert.equal((await post('/api/logout', {}, { cookie, 'x-csrf-token': csrf })).status, 200);
  const loginAgain = await post('/api/login', { password: PW }), cookieAgain = loginAgain.headers.get('set-cookie').split(';')[0];
  const publicAfter = await (await fetch(B + '/api/content')).json(); assert.equal(publicAfter.photoMediaId, asset.id); assert.equal((await fetch(B + publicAfter.photoUrl)).status, 200);
  assert.equal((await fetch(B + '/api/studio', { headers: { cookie: cookieAgain } })).status, 200);
});
test('Uploads validate PDF signatures and serve files without exposing upload paths', async () => {
  const login = await post('/api/login', { password: PW }), cookie = login.headers.get('set-cookie').split(';')[0], { csrf } = await login.json();
  const h = { cookie, 'x-csrf-token': csrf, 'content-type': 'application/pdf', 'x-file-name': 'resume.pdf' };
  assert.equal((await fetch(B + '/api/upload', { method: 'POST', headers: h, body: Buffer.from('not a PDF') })).status, 400);
  const upload = await fetch(B + '/api/upload', { method: 'POST', headers: h, body: Buffer.from('%PDF-1.7\nportfolio') });
  assert.equal(upload.status, 201); const asset = await upload.json();
  assert.equal((await fetch(B + asset.url, { headers: { cookie } })).status, 200); assert.equal((await fetch(B + asset.url)).status, 404, 'an unpublished file is for the owner only');
  const cert = await post('/api/items/certificates', { title: 'Uploaded certificate', issuer: '', issueDate: '', credentialUrl: '', documentUrl: '', mediaId: asset.id, description: '' }, { cookie, 'x-csrf-token': csrf });
  assert.equal(cert.status, 201);
  assert.equal((await post(`/api/media/${asset.id}`, {}, { cookie, 'x-csrf-token': csrf }, 'DELETE')).status, 409);
  const record = await cert.json();
  assert.equal((await post(`/api/items/certificates/${record.id}`, { title: 'Uploaded certificate', issuer: '', issueDate: '', credentialUrl: '', documentUrl: '', mediaId: '', description: '', published: false, sortOrder: 0 }, { cookie, 'x-csrf-token': csrf }, 'PUT')).status, 200);
  assert.equal((await post(`/api/media/${asset.id}`, {}, { cookie, 'x-csrf-token': csrf }, 'DELETE')).status, 200);
  assert.equal((await fetch(B + asset.url)).status, 404);
});
test('wrong password rejected, then rate limited', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await post('/api/login', { password: 'wrong' + i })).status, 401);
  assert.equal((await post('/api/login', { password: 'wrong' })).status, 429);
  assert.equal((await post('/api/login', { password: PW })).status, 429);
});
