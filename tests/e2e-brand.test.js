'use strict';
// Empty sections, inbox, professional links, photo crop, preview and resume visibility in a real browser.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start, openPage, login, pdf } = require('./browser-helpers');
let env, p; const open = name => p.click(`#studioNav button:has-text("${name}")`), msg = re => p.waitForFunction(s => new RegExp(s).test(document.getElementById('studioMsg').textContent), re.source);
const publish = async () => { await p.click('#studioEditor .btn.p'); await msg(/Published/); };
before(async () => { env = await start(3630); });
after(() => env.stop());

test('every section exists before any content is added, without fake downloads', async () => {
  const v = await openPage(env); await v.waitForSelector('#projectsListEmpty .slot');
  for (const h of ['#projects', '#certs', '#intern', '#resume', '#links']) { assert.ok(await v.locator(h).isVisible(), h); assert.ok(await v.locator(`#navLinks a[href="${h}"]`).isVisible(), h); }
  assert.equal(await v.locator('main .slot').count(), 4); assert.equal(await v.locator('#resume a[download]').count(), 0); assert.ok(await v.locator('#resumeButton').isHidden());
  assert.deepEqual((await v.locator('.link-card strong').allTextContents()).sort(), ['GeeksforGeeks', 'GitHub', 'LeetCode', 'LinkedIn', 'Personal website']); assert.deepEqual(v.problems, []); await v.context().close();
});
test('a message reaches the inbox even when email fails; read, archive, delete', async () => {
  env.state.failMail = true; const v = await openPage(env); for (const [f, t] of [['Name', 'Asha'], ['Email', 'asha@example.com'], ['Subject', 'Internship'], ['Message', 'We liked your work <b>a lot</b>']]) await v.fill('#cf' + f, t); await v.click('#cfSend'); await v.waitForSelector('#cfDone:not([hidden])'); for (let i = 0; i < 100 && env.state.refused < 2; i++) await v.waitForTimeout(50); assert.equal(env.state.refused, 2); env.state.failMail = false; await v.context().close();
  p = await openPage(env); await login(p); await p.waitForSelector('.message.new'); await p.waitForFunction(() => document.getElementById('lkBadge').textContent === '1'); assert.match(await p.title(), /^\(1\)/);
  await p.click('.message-head'); await p.waitForSelector('.message-text'); assert.equal(await p.textContent('.message-text'), 'We liked your work <b>a lot</b>'); assert.match(await p.getAttribute('.message-body a', 'href'), /^mailto:asha@example\.com\?subject=Re%3A%20Internship/); await p.waitForFunction(() => document.getElementById('lkBadge').hidden);
  assert.match(await p.textContent('.mail.failed'), /could not be reached/); await p.click('.mail >> text=Try again'); await p.waitForSelector('.mail.sent'); assert.equal(env.mails.length, 1);
  await p.click('text=Mark as unread'); await p.waitForSelector('.message.new'); await p.click('.message-head'); await p.waitForSelector('.message:not(.new)'); await p.click('.message-body >> text=Archive'); await msg(/Archived/); assert.equal(await p.locator('.message').count(), 0);
  await open('Inbox'); await p.click('.inbox-tabs >> text=Archived'); await p.click('.message-head'); await p.click('.message-body >> text=Delete'); await msg(/deleted/); assert.equal(await p.locator('.message').count(), 0);
});
test('links: standard places, custom links, activate and unpublish', async () => {
  await open('Professional links'); await p.click('text=Add LeetCode'); await p.fill('#edit_url', 'leetcode.com/u/me'); await publish(); await p.click('#studioAdd'); await p.fill('#edit_label', 'My blog'); await p.fill('#edit_url', 'blog.example.com'); await publish();
  const v = await openPage(env); await v.waitForSelector('#linksList li:nth-child(6)'); assert.equal(await v.getAttribute('.link-card:has-text("LeetCode")', 'href'), 'https://leetcode.com/u/me'); assert.equal(await v.getAttribute('.link-card:has-text("My blog")', 'href'), 'https://blog.example.com/');
  await p.click('.studio-entry:has-text("My blog") >> text=Edit'); await p.uncheck('#edit_active'); await publish(); await p.click('.studio-entry:has-text("LeetCode") >> text=Unpublish'); await msg(/Unpublished/);
  await v.reload(); await v.waitForSelector('#linksList li:nth-child(5)'); assert.equal(await v.locator('#linksList li').count(), 5); assert.equal(await v.locator('a.link-card:has-text("LeetCode")').count(), 0); await v.context().close();
});
test('photo: crop, upload, preview without publishing, then publish', async () => {
  const png = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#a33'; x.fillRect(0, 0, 800, 600); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await open('Profile'); await p.setInputFiles('#up_photoUrl', { name: 'me.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('.crop-frame'); await p.keyboard.press('ArrowRight'); await p.fill('#cropZoom', '1.5'); await p.click('text=Use crop'); await p.waitForFunction(() => /uploaded/.test(document.querySelector('.upload-field [role=status]').textContent)); assert.equal(await p.locator('.crop').count(), 0);
  await p.fill('#edit_headline', 'Preview headline'); await p.click('#studioEditor >> text=Preview'); await p.waitForSelector('#previewBar:not([hidden])'); assert.equal(await p.textContent('#heroHeadline'), 'Preview headline'); assert.equal((await (await fetch(env.base + '/api/content')).json()).headline || '', '');
  await p.click('#previewBack'); assert.equal(await p.inputValue('#edit_headline'), 'Preview headline'); await publish();
  const v = await openPage(env); await v.waitForSelector('#hp.custom'); const [w, h] = await v.evaluate(async () => { const i = document.getElementById('hp'); await i.decode(); return [i.naturalWidth, i.naturalHeight]; }); assert.ok(Math.abs(w / h - 1007 / 1291) < .01, w + 'x' + h); await v.context().close();
});
test('resume can be unpublished and published again; internship shows Present, skills and certificate', async () => {
  const file = n => ({ name: n, mimeType: 'application/pdf', buffer: pdf('Doc') }), uploaded = f => p.waitForFunction(x => /uploaded/.test(document.getElementById(x).closest('.field').querySelector('[role=status]').textContent), f);
  await open('Resume'); await p.setInputFiles('#up_resumeUrl', file('cv.pdf')); await uploaded('up_resumeUrl'); await publish(); const has = async () => !!(await (await fetch(env.base + '/api/content')).json()).resume; assert.ok(await has());
  await p.click('#studioEditor >> text=Unpublish'); await msg(/Unpublished/); assert.ok(!await has()); await publish(); assert.ok(await has());
  await open('Internships'); await p.click('#studioAdd'); await p.fill('#edit_role', 'Test intern'); await p.fill('#edit_startDate', '2026-06'); await p.check('#edit_current'); await p.fill('#edit_skills', 'Verilog, Python'); await p.setInputFiles('#up_documentUrl', file('intern.pdf')); await uploaded('up_documentUrl'); await publish();
  const v = await openPage(env); await v.waitForSelector('#internshipsList li'); assert.match(await v.textContent('#internshipsList'), /June 2026 – Present/); assert.equal(await v.locator('#internshipsList .tags li').count(), 2); assert.ok((await v.locator('#internshipsList .tags li').first().boundingBox()).height < 40, 'skill tags keep their own style'); await v.click('#internshipsList >> text=View certificate'); await v.waitForSelector('#viewerBody canvas'); assert.deepEqual(v.problems, []); await v.context().close(); assert.deepEqual(p.problems, []);
});
test('a content request that never gets an answer is repeated by itself; a message is repeated with the same id', async () => {
  const v = await openPage(env); let n = 0; await v.route('**/api/content', r => { if (++n > 1) r.continue(); }); await v.reload(); await v.waitForSelector('.link-card', { state: 'attached' }); assert.equal(n, 2);
  const sent = []; await v.route('**/api/contact', r => { sent.push(r.request().postDataJSON().submissionId); r.abort(); }); await v.click('#skip'); await v.waitForFunction(() => getComputedStyle(document.getElementById('intro')).visibility === 'hidden'); for (const [f, t] of [['Name', 'A'], ['Email', 'a@example.com'], ['Message', 'Hi']]) await v.fill('#cf' + f, t); await v.click('#cfSend'); await v.waitForSelector('#cfStatus.error'); assert.equal(sent.length, 3); assert.equal(new Set(sent).size, 1); assert.ok(await v.locator('#cfDone').isHidden()); assert.equal(await v.inputValue('#cfMessage'), 'Hi');
  // The first answer is lost after the server stored the message: the repeat is confirmed and nothing is stored twice.
  await v.unroute('**/api/contact'); let k = 0; await v.route('**/api/contact', async r => { const a = await r.fetch(); if (++k === 1) return r.abort(); return r.fulfill({ response: a }); }); await v.click('#cfSend'); await v.waitForSelector('#cfDone:not([hidden])'); assert.equal(k, 2); await open('Inbox'); await p.click('.inbox-tabs >> text=Refresh'); await p.locator('.inbox-tabs button').first().click(); await p.waitForSelector('.message'); assert.equal(await p.locator('.message').count(), 1); await v.context().close();
});
test('a failed content request is shown with a working retry', async () => {
  const v = await openPage(env); await v.route('**/api/content', r => r.abort()); await v.reload(); await v.waitForSelector('#loadNote:not([hidden])'); await v.unroute('**/api/content'); await v.click('#skip'); await v.waitForFunction(() => getComputedStyle(document.getElementById('intro')).visibility === 'hidden'); await v.click('#loadRetry'); await v.waitForSelector('#internshipsList li'); assert.ok(await v.locator('#loadNote').isHidden()); await v.context().close();
});
