'use strict';
// Project editor, technology picker, skill sync, image sizes and the overview in a real browser.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start, openPage, login } = require('./browser-helpers');
let env, p; const open = name => p.click(`#studioNav button:has-text("${name}")`), msg = re => p.waitForFunction(s => new RegExp(s).test(document.getElementById('studioMsg').textContent), re.source), content = async () => (await fetch(env.base + '/api/content')).json();
const publish = async () => { await p.click('#studioEditor .btn.p'); await msg(/Published/); }, picture = (w, h) => p.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#365'; x.fillRect(0, 0, w, h); return c.toDataURL('image/png').split(',')[1]; }, [w, h]).then(s => Buffer.from(s, 'base64'));
const uploaded = id => p.waitForFunction(x => /uploaded|changed/.test(document.getElementById(x).closest('.field').querySelector('[role=status]').textContent), id), size = u => fetch(env.base + u).then(r => r.arrayBuffer()).then(b => b.byteLength);
before(async () => { env = await start(3650); p = await openPage(env); await login(p); });
after(() => env.stop());

test('technologies are picked, searched and typed; skills appear with their projects', async () => {
  await open('Projects'); await p.click('#studioAdd'); await p.fill('#edit_title', 'Vision bot'); await p.fill('#edit_summary', 'Short text'); await p.fill('#edit_description', 'Long text'); await p.click('#edit_languages'); await p.click('.pick-list:not([hidden]) li:has-text("Python")'); await p.fill('#edit_libraries', 'openc'); await p.keyboard.press('Enter'); await p.fill('#edit_technologies', 'Soldering, python'); await publish();
  const c = await content(); assert.equal(c.projects[0].libraries, 'OpenCV'); assert.deepEqual(c.skills.map(s => s.name).sort(), ['OpenCV', 'Python', 'Soldering']);
  await open('Skills'); await p.click('.auto button:has-text("Python")'); await p.fill('#edit_level', 'Advanced'); await publish(); await p.click('#studioAdd'); await p.fill('#edit_name', 'PYTHON'); await p.click('#studioEditor .btn.p'); assert.match(await p.textContent('.field-error'), /already in your skills/); await p.click('#studioEditor >> text=Cancel');
  const v = await openPage(env); await v.waitForSelector('.uses'); const chip = v.locator('.ic', { hasText: 'Python' }); assert.equal(await chip.count(), 1); assert.match(await chip.textContent(), /Advanced1 projectVision bot/); await v.click('.more summary'); assert.ok(await v.isVisible('text=Long text')); assert.deepEqual(v.problems, []); await v.context().close();
});
test('cover image: shape, several sizes, kept original, repositioning; preview before publishing', async () => {
  await open('Projects'); await p.click('.studio-entry >> text=Edit'); const png = await picture(1600, 1000); await p.setInputFiles('#up_thumbnail', { name: 'cover.png', mimeType: 'image/png', buffer: png }); await p.click('.ratios >> text=1:1'); await p.click('.crop >> text=Use crop'); await uploaded('up_thumbnail');
  await p.click('#studioEditor >> text=Preview'); await p.waitForSelector('#previewBar:not([hidden])'); await p.waitForSelector('.project .shot img'); assert.equal((await content()).projects[0].thumbnail, ''); await p.click('#previewBack'); await publish();
  const t = (await content()).projects[0]; assert.deepEqual(t.thumbnailSet.match(/ \d+w/g), [' 480w', ' 800w', ' 1000w']); assert.equal(t.thumbnailOriginal, undefined); assert.ok(!JSON.stringify(t).includes('Original'));
  const v = await openPage(env); const [nw, nh, cw, ch, fit] = await v.evaluate(async () => { const i = document.querySelector('.shot img'); i.loading = 'eager'; await i.decode(); return [i.naturalWidth, i.naturalHeight, i.parentNode.clientWidth, i.parentNode.clientHeight, getComputedStyle(i).objectFit]; }); assert.ok(Math.abs(nw / nh - 1) < .02); assert.ok(Math.abs(cw / ch - 16 / 9) < .02); assert.equal(fit, 'contain'); await v.context().close();
  await p.click('.studio-entry >> text=Edit'); const kept = await p.inputValue('[name=thumbnailOriginal]'); assert.equal(await size(kept), png.length); await p.click('text=Adjust position'); await p.click('.ratios >> text=16:9'); await p.click('.crop >> text=Use crop'); await uploaded('up_thumbnail'); assert.equal(await p.inputValue('[name=thumbnailOriginal]'), kept); await publish(); assert.notEqual((await content()).projects[0].thumbnail, t.thumbnail);
});
test('gallery images are resized for the page and removed technologies leave the skills', async () => {
  await p.click('.studio-entry >> text=Edit'); await p.setInputFiles('#up_images', { name: 'big.png', mimeType: 'image/png', buffer: await picture(2600, 1300) }); await uploaded('up_images'); assert.equal(await p.evaluate(async () => { const i = document.querySelector('.thumb img'); await i.decode(); return i.naturalWidth; }), 1920);
  await p.click('[aria-label="Remove OpenCV"]'); await publish(); assert.ok(!(await content()).skills.some(s => s.name === 'OpenCV')); await p.click('.studio-entry >> text=Unpublish'); await msg(/Unpublished/); assert.deepEqual((await content()).skills.map(s => s.name), ['Python']);
});
test('visitor gets the confirmation screen only after the message is stored; the overview shows it', async () => {
  const v = await openPage(env); for (const [f, t] of [['Name', 'Ravi'], ['Email', 'ravi@example.com'], ['Subject', 'Hello'], ['Message', 'I like your projects']]) await v.fill('#cf' + f, t);
  await v.route('**/api/contact', r => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"Could not be delivered."}' })); await v.click('#cfSend'); await v.waitForSelector('#cfStatus.error'); assert.ok(await v.locator('#cfDone').isHidden()); await v.unroute('**/api/contact');
  await v.click('#cfSend'); await v.waitForSelector('#cfDone:not([hidden])'); assert.match(await v.textContent('#cfDone'), /Transmission received.*Great ideas begin/s); await v.click('#cfAgain'); assert.equal(await v.inputValue('#cfMessage'), ''); await v.context().close();
  await p.reload(); await p.click('#skip'); await p.waitForFunction(() => document.getElementById('lkBadge').textContent === '1'); await p.click('#lk'); await p.waitForSelector('.stat.alert'); assert.match(await p.textContent('.home-cols .message.new'), /Ravi/); const stats = await p.locator('.stat').allTextContents(); assert.ok(stats.includes('Unread1waiting for you') && stats.some(s => s.startsWith('Projects1')), stats.join('|')); assert.ok(await p.locator('.activity li').count() > 3);
  await p.click('.home-cols .message-head'); await p.waitForSelector('.message-text'); assert.equal(await p.textContent('.message-text'), 'I like your projects'); assert.deepEqual(p.problems.filter(x => !/status of (400|409)/.test(x)), []);
});
