'use strict';
// Visitor journeys in a real browser. Content is seeded through the real API.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start, openPage, login, PW } = require('./browser-helpers');
let env;
before(async () => {
  env = await start(3620);
  const r = await fetch(env.base + '/api/login', { method: 'POST', body: JSON.stringify({ password: PW }) }), h = { cookie: r.headers.get('set-cookie').split(';')[0], 'x-csrf-token': (await r.json()).csrf };
  const add = (s, b) => fetch(env.base + '/api/items/' + s, { method: 'POST', headers: h, body: JSON.stringify({ ...b, published: true }) }).then(x => assert.equal(x.status, 201));
  for (const n of [1, 2, 3, 4]) { await add('certificates', { title: 'Certificate with a fairly long title ' + n, issuer: 'Issuer' }); await add('projects', { title: 'Project ' + n, description: 'Averyveryverylongunbrokenwordthatcouldpushthelayoutsideways'.repeat(3), technologies: 'Python, NLP' }); }
  await add('education', { institution: 'College', startDate: '2024-08', endDate: '2028' }); await add('skills', { name: 'Python', level: 'Advanced' });
});
after(() => env.stop());

test('contact form: validation, confirmed success and honest failure', async () => {
  const v = await openPage(env); await v.click('#cfSend'); assert.match(await v.textContent('#cfStatus'), /fill in your name/); await v.fill('#cfName', 'Visitor'); await v.fill('#cfEmail', 'visitor@example.com'); await v.fill('#cfSubject', 'Collaboration'); await v.fill('#cfMessage', 'Hello from the browser test'); await v.click('#cfSend'); await v.waitForSelector('#cfDone:not([hidden])'); await v.click('#cfAgain'); for (let i = 0; i < 50 && !env.mails.length; i++) await v.waitForTimeout(50); assert.equal(env.mails.length, 1); assert.equal(env.mails[0].reply_to, 'visitor@example.com');
  env.state.failMail = true; await v.route('**/api/contact', r => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"Your message could not be delivered. Please try again or email me directly."}' })); await v.fill('#cfSubject', 'Two'); await v.fill('#cfName', 'V'); await v.fill('#cfEmail', 'v@example.com'); await v.fill('#cfMessage', 'Hello again, second one'); await v.click('#cfSend'); await v.waitForSelector('#cfStatus.error'); assert.match(await v.textContent('#cfStatus'), /could not be delivered/); assert.equal(await v.inputValue('#cfMessage'), 'Hello again, second one'); await v.context().close();
});
test('AI walkthrough and network labels respond to input', async () => {
  const v = await openPage(env); for (const [i, sel] of [[0, '.llm-text'], [1, '.tok-col'], [2, '.emb-row'], [3, '.att path'], [4, '.layer'], [5, '.out-row']]) { await v.click(`#llmTab${i}`); assert.ok(await v.locator('#llmView ' + sel).count() > 0, sel); }
  const before = await v.inputValue('#llmInput'); await v.locator('.out-row').first().click(); assert.ok((await v.inputValue('#llmInput')).length > before.length); await v.fill('#llmInput', '<img src=x onerror=alert(1)>'); await v.click('#llmTab0'); assert.equal(await v.locator('#llmView img').count(), 0);
  await v.click('#archTab2'); assert.match(await v.textContent('#archPanel'), /Natural language/); await v.click('.net-label:has-text("RAG")'); assert.match(await v.textContent('#neuralCaption'), /Retrieval/); await v.context().close();
});
test('layouts: no sideways overflow from phone to wide screens; mobile menu and reduced motion work', async () => {
  await Promise.all([[360, 740], [390, 844], [768, 1024], [1080, 800], [1366, 768], [1920, 1080]].map(async ([width, height]) => {
    const v = await openPage(env, { viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 800 }); await v.waitForSelector('.cert-card'); const o = await v.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(o[0] <= o[1], `${width}: ${o}`);
    if (width < 1260) { await v.click('#menu'); await v.click('#navLinks a[href="#contact"]'); assert.equal(await v.getAttribute('#menu', 'aria-expanded'), 'false'); } await v.context().close();
  }));
});
test('branding: logo, favicon, portrait and every image load; every menu link has a visible target', async () => {
  const v = await openPage(env), failed = []; v.on('response', r => { if (r.status() >= 400) failed.push(r.url()); }); await v.waitForSelector('.cert-card');
  await v.evaluate(async () => { document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; }); await Promise.all([...document.images].filter(i => i.src).map(i => i.decode())); });
  const images = await v.evaluate(() => [...document.images].map(i => [i.getAttribute('src'), i.naturalWidth, i.naturalHeight, i.clientWidth, i.clientHeight, i.className]));
  for (const [src, w, , , , ] of images) assert.ok(w > 0, 'broken image ' + src);
  const marks = images.filter(i => i[5] === 'mark'); assert.ok(marks.length >= 3); for (const [src, w, h, cw, ch] of marks) assert.ok(Math.abs(w / h - cw / ch) < .05, `distorted ${src} ${w}x${h} ${cw}x${ch}`);
  for (const f of ['/favicon.svg', '/assets/brand/apple-touch-icon.png', '/assets/brand/social-card.jpg', '/assets/brand/cp-monogram.svg']) assert.equal((await fetch(env.base + f)).status, 200, f);
  for (const h of await v.locator('#navLinks a:not([hidden])').evaluateAll(a => a.map(x => x.hash))) assert.ok(await v.locator(h).isVisible(), h);
  assert.deepEqual(failed, []); assert.deepEqual(v.problems, []); await v.context().close();
});
test('portrait cutout keeps the shoulder, collar and sleeve that an earlier version cut away', async () => {
  const v = await openPage(env); const a = await v.evaluate(async () => { const i = new Image(); i.src = '/assets/portrait-hd.webp'; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [[310, 475], [200, 525], [130, 552], [85, 640], [60, 830], [30, 1000], [950, 760], [30, 300], [900, 200], [150, 450]].map(([p, q]) => x.getImageData(p, q, 1, 1).data[3]); });
  a.slice(0, 7).forEach((n, i) => assert.ok(n > 200, `suit point ${i} is transparent (${n})`)); a.slice(7).forEach((n, i) => assert.ok(n < 20, `background point ${i} is not transparent (${n})`)); await v.context().close();
});
test('processor blocks explain themselves and an instruction runs; skills appear as chips', async () => {
  const v = await openPage(env, { reducedMotion: 'reduce' }); await v.click('.b-cache'); assert.match(await v.textContent('#chipInfo'), /recently used data/); await v.click('#chipRun'); assert.match(await v.textContent('#chipInfo'), /Fetch/); await v.waitForFunction(() => document.querySelector('#chipInfo h3').textContent === 'Decode'); await v.click('#chipRun');
  await v.waitForSelector('.ic'); assert.equal(await v.textContent('.ic .skill-name'), 'Python'); assert.deepEqual(await v.locator('.skill-name').allTextContents(), ['Python', 'NLP']); await v.context().close();
});
test('every stored record is unchanged after visitors and the owner open the site', async () => {
  const read = async () => { const c = await (await fetch(env.base + '/api/content')).json(); delete c.contactEnabled; return JSON.stringify(c); }, before = await read(), v = await openPage(env); await login(v);
  for (const s of ['Links', 'Projects', 'Certificates', 'Skills', 'Resume', 'Files']) await v.click(`#studioNav button:has-text("${s}")`); assert.ok(await v.locator('.studio-brand svg').isVisible()); await v.click('[data-close]'); assert.equal(await read(), before); assert.equal(JSON.parse(before).certificates.length, 4); await v.context().close();
});
