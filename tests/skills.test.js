'use strict';
// Skills follow the projects: one source of truth, no duplicates, own entries always kept.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const mock = require('./mock-supabase'), { boot } = require('./boot'), { mergeSkills, technologies } = require('../lib/skills'), { validateRecord, COLLECTIONS } = require('../lib/validation');
const KEY = 'service-role-test-key'; let app, db;
before(async () => { db = await mock(3496, KEY); app = await boot({ SUPABASE_URL: 'http://127.0.0.1:3496', SUPABASE_SERVICE_ROLE_KEY: KEY }); });
after(() => { app.stop(); db.close(); });
const pub = async () => (await app.call('/api/content', 'GET', undefined, {})).data, names = async () => (await pub()).skills.map(s => s.name).sort();
const add = async (s, b) => { const r = await app.call('/api/items/' + s, 'POST', { published: true, ...b }); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data; };

test('technology names: case, spelling variants and duplicates; C, C++ and C# stay separate', () => {
  assert.deepEqual(technologies('python, React.js, PYTHON,  reactjs\nMy Tool, my  tool'), ['Python', 'React', 'My Tool']); assert.deepEqual(technologies('C, C++, c#, constructor, __proto__'), ['C', 'C++', 'C#', 'constructor', '__proto__']);
  const s = mergeSkills([], [{ id: 'a', title: 'A', languages: 'Python', technologies: 'python, Soldering' }]); assert.deepEqual(s.map(x => [x.name, x.category, x.projects.length]), [['Python', 'Programming', 1], ['Soldering', 'Other technologies', 1]]);
});
test('skills follow projects through create, edit, unpublish and delete; own skills survive', async () => {
  await add('skills', { name: 'python', category: 'My category', level: 'Advanced' }); await add('skills', { name: 'Public speaking' });
  const a = await add('projects', { title: 'A', languages: 'Python', frameworks: 'React, FastAPI', databases: 'postgres' }), b = await add('projects', { title: 'B', languages: 'PYTHON', libraries: 'OpenCV', aiTools: 'PyTorch' });
  assert.deepEqual(await names(), ['FastAPI', 'OpenCV', 'PostgreSQL', 'Public speaking', 'PyTorch', 'React', 'python']);
  const py = (await pub()).skills.find(s => s.name === 'python'); assert.deepEqual([py.category, py.level, py.projects.map(p => p.title)], ['My category', 'Advanced', ['A', 'B']]);
  await app.call('/api/items/projects/' + a.id, 'PUT', { frameworks: 'Flask', published: true }); assert.deepEqual(await names(), ['Flask', 'OpenCV', 'PostgreSQL', 'Public speaking', 'PyTorch', 'python']);
  await app.call('/api/items/projects/' + a.id, 'PUT', { published: false }); assert.deepEqual(await names(), ['OpenCV', 'Public speaking', 'PyTorch', 'python']);
  await app.call('/api/items/projects/' + b.id, 'DELETE'); assert.deepEqual(await names(), ['Public speaking', 'python']); assert.deepEqual((await pub()).skills.find(s => s.name === 'python').projects, []);
  const twin = await app.call('/api/items/skills', 'POST', { name: 'PYTHON' }); assert.deepEqual([twin.status, twin.data.code, twin.data.field], [409, 'duplicate', 'name']);
  await app.call('/api/items/projects/' + a.id, 'PUT', { published: true }); await add('skills', { name: 'Flask', hidden: true }); assert.ok(!(await names()).includes('Flask'));
});
test('preview returns the would-be page, validates like a save and stores nothing', async () => {
  const before = JSON.stringify(await pub()), p = await app.call('/api/preview', 'POST', { section: 'projects', data: { title: 'Draft', languages: 'Rust', repo: 'github.com/a/b' } }); assert.equal(p.status, 200); assert.ok(p.data.skills.some(s => s.name === 'Rust')); assert.equal(p.data.projects.at(-1).repo, 'https://github.com/a/b');
  assert.equal((await app.call('/api/preview', 'POST', { data: { headline: 'Draft headline' } })).data.headline, 'Draft headline'); assert.deepEqual((await app.call('/api/preview', 'POST', { section: 'projects', data: { title: 'x', demo: 'javascript:1' } })).data.field, 'demo');
  assert.equal((await app.call('/api/preview', 'POST', { data: {} }, {})).status, 401); assert.equal(JSON.stringify(await pub()), before);
});
test('originals, change times and damaged image sizes', async () => {
  const id = '11111111-1111-4111-8111-111111111111', url = '/api/media/file/' + id; await add('projects', { title: 'Pic', thumbnail: url, thumbnailSet: url + ' 480w', thumbnailOriginal: url.replace(/1$/, '2') });
  const c = await pub(), p = c.projects.find(x => x.title === 'Pic'); assert.equal(p.thumbnailSet, url + ' 480w'); assert.ok(!JSON.stringify(c).includes('Original') && !('updatedAt' in p)); const s = (await app.call('/api/studio')).data.collections.projects.find(x => x.title === 'Pic'); assert.ok(s.thumbnailOriginal && s.updatedAt);
  assert.throws(() => validateRecord(COLLECTIONS.projects, { title: 'x', thumbnailSet: 'https://evil.example/a.png 480w' }), /damaged/); assert.throws(() => validateRecord(COLLECTIONS.projects, { title: 'x', startDate: '2026-05', endDate: '2026-04-30' }), /before the start/); validateRecord(COLLECTIONS.projects, { title: 'x', startDate: '2026-05-10', endDate: '2026-05' });
});
