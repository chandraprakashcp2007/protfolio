'use strict';
// Visitor journeys in a real browser. Content is seeded through the real API.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start, openPage, PW } = require('./browser-helpers');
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
  const v = await openPage(env); await v.click('#cfSend'); assert.match(await v.textContent('#cfStatus'), /fill in your name/); await v.fill('#cfName', 'Visitor'); await v.fill('#cfEmail', 'visitor@example.com'); await v.fill('#cfMessage', 'Hello from the browser test'); await v.click('#cfSend'); await v.waitForSelector('#cfStatus.ok'); assert.equal(env.mails.length, 1); assert.equal(env.mails[0].reply_to, 'visitor@example.com');
  env.state.failMail = true; await v.fill('#cfName', 'V'); await v.fill('#cfEmail', 'v@example.com'); await v.fill('#cfMessage', 'Hello again, second one'); await v.click('#cfSend'); await v.waitForSelector('#cfStatus.error'); assert.match(await v.textContent('#cfStatus'), /could not be delivered/); assert.equal(await v.inputValue('#cfMessage'), 'Hello again, second one'); await v.context().close();
});
test('AI walkthrough and network labels respond to input', async () => {
  const v = await openPage(env); for (const [i, sel] of [[0, '.llm-text'], [1, '.tok-col'], [2, '.emb-row'], [3, '.att path'], [4, '.layer'], [5, '.out-row']]) { await v.click(`#llmTab${i}`); assert.ok(await v.locator('#llmView ' + sel).count() > 0, sel); }
  const before = await v.inputValue('#llmInput'); await v.locator('.out-row').first().click(); assert.ok((await v.inputValue('#llmInput')).length > before.length); await v.fill('#llmInput', '<img src=x onerror=alert(1)>'); await v.click('#llmTab0'); assert.equal(await v.locator('#llmView img').count(), 0);
  await v.click('#archTab2'); assert.match(await v.textContent('#archPanel'), /Natural language/); await v.click('.net-label:has-text("RAG")'); assert.match(await v.textContent('#neuralCaption'), /Retrieval/); await v.context().close();
});
test('layouts: no sideways overflow from phone to wide screens; mobile menu and reduced motion work', async () => {
  await Promise.all([[360, 740], [390, 844], [768, 1024], [1080, 800], [1440, 900], [1920, 1080]].map(async ([width, height]) => {
    const v = await openPage(env, { viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 800 }); await v.waitForSelector('.cert-card'); const o = await v.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(o[0] <= o[1], `${width}: ${o}`);
    if (width < 1080) { await v.click('#menu'); await v.click('#navLinks a[href="#contact"]'); assert.equal(await v.getAttribute('#menu', 'aria-expanded'), 'false'); } await v.context().close();
  }));
});
