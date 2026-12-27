'use strict';
// Full owner and visitor journeys in a real browser. Run with: npm run test:e2e (needs Chrome or Edge installed).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { start, openPage, login, pdf } = require('./browser-helpers');
let env, owner; const file = (name, buffer, mimeType = 'application/pdf') => ({ name, mimeType, buffer });
const open = (p, name) => p.click(`#studioNav button:has-text("${name}")`), msg = (p, re) => p.waitForFunction(s => new RegExp(s).test(document.getElementById('studioMsg').textContent), re.source);
const publish = async p => { await p.click('#studioEditor .btn.p'); await msg(p, /Published/); };
before(async () => { env = await start(3610); owner = await openPage(env); await login(owner); });
after(() => env.stop());

test('owner adds, publishes, edits and removes a link; bad links show a readable error', async () => {
  const p = owner; await open(p, 'Links'); await p.click('#studioAdd'); await p.fill('#edit_label', 'Kaggle "ML" 🚀'); await p.fill('#edit_url', 'javascript:alert(1)'); await p.click('#studioEditor .btn.p');
  assert.match(await p.textContent('.field-error'), /not allowed/); assert.doesNotMatch(await p.textContent('#studioMsg'), /JSON|token/i); assert.equal(await p.inputValue('#edit_label'), 'Kaggle "ML" 🚀');
  await p.fill('#edit_url', 'kaggle.com/me?x="1"&y=த'); await publish(p);
  const visitor = await openPage(env), a = visitor.locator('#soc a', { hasText: 'Kaggle' }); await a.waitFor(); assert.equal(await a.getAttribute('href'), 'https://kaggle.com/me?x=%221%22&y=%E0%AE%A4');
  await p.click('.studio-entry button:has-text("Edit")'); await p.fill('#edit_label', 'Kaggle'); await p.click('text=Move to drafts'); await msg(p, /draft/);
  await visitor.reload(); await visitor.waitForFunction(() => document.querySelectorAll('.ic').length > 0); assert.equal(await a.count(), 0);
  await p.click('.studio-entry button:has-text("Delete")'); await msg(p, /Deleted/); assert.equal(await p.locator('.studio-entry').count(), 0); await visitor.context().close();
});
test('certificates: upload, preview, publish, reorder, public carousel, viewer and download', async () => {
  const p = owner; await open(p, 'Certificates');
  for (const n of ['One', 'Two', 'Three', 'Four', 'Five']) {
    await p.click('#studioAdd'); await p.setInputFiles('#up_documentUrl', file(`${n}.pdf`, pdf(`Certificate ${n}`, 2))); await p.waitForSelector('.upload-page canvas'); await p.waitForFunction(() => /uploaded/.test(document.querySelector('.upload-field [role=status]').textContent));
    await p.fill('#edit_title', `Cert ${n}`); await p.fill('#edit_issuer', 'Test issuer'); await p.fill('#edit_issueDate', '2026-03-01'); await p.fill('#edit_credentialUrl', 'example.com/verify'); await publish(p);
  }
  await p.click('[aria-label="Move Cert Two up"]'); await msg(p, /Order saved/);
  const v = await openPage(env); await v.waitForSelector('.cert-card'); assert.deepEqual((await v.locator('.cert-card h3').allTextContents()).slice(0, 2), ['Cert Two', 'Cert One']); assert.match(await v.textContent('.cert-body .meta'), /1 March 2026/);
  await v.locator('#certs').scrollIntoViewIfNeeded(); await v.waitForSelector('.cert-page canvas'); const x = () => v.evaluate(() => document.getElementById('certificatesList').scrollLeft);
  await v.click('#certNext'); await v.waitForFunction(() => document.getElementById('certificatesList').scrollLeft > 200); await v.click('#certPrev'); await v.waitForFunction(() => document.getElementById('certificatesList').scrollLeft < 5); assert.ok(await x() < 5);
  await v.locator('.cert-open').first().click(); await v.waitForSelector('#viewerBody canvas:nth-of-type(2)'); assert.equal(await v.textContent('#viewerTitle'), 'Cert Two'); await v.keyboard.press('ArrowRight'); assert.equal(await v.textContent('#viewerTitle'), 'Cert One'); await v.click('#viewerPrev'); assert.equal(await v.textContent('#viewerCount'), '1 of 5');
  await v.waitForSelector('#viewerBody canvas'); const [d] = await Promise.all([v.waitForEvent('download'), v.click('#viewerActions a')]); assert.equal(d.suggestedFilename(), 'Two.pdf'); assert.deepEqual(require('node:fs').readFileSync(await d.path()), pdf('Certificate Two', 2));
  await v.keyboard.press('Escape'); assert.equal(await v.locator('#viewer[open]').count(), 0); assert.deepEqual(v.problems, []); await v.context().close();
});
test('wrong file type is refused with a message', async () => {
  const p = owner; await open(p, 'Resume'); await p.setInputFiles('#up_resumeUrl', file('fake.pdf', Buffer.from('<html>'))); await p.waitForSelector('.field-error'); assert.match(await p.textContent('.field-error'), /fake\.pdf: File contents do not match/); p.problems.length = 0;
});
test('resume: upload, publish, preview, download, replace', async () => {
  const p = owner; await open(p, 'Resume');
  await p.setInputFiles('#up_resumeUrl', file('small.pdf', pdf('Resume v1'))); await p.waitForFunction(() => /small.pdf uploaded/.test(document.querySelector('.upload-field [role=status]').textContent)); await p.fill('#edit_resumeTitle', 'Chandra Prakash — CV'); await p.fill('#edit_resumeUpdated', '2026-12-01'); await publish(p);
  await p.setInputFiles('#up_resumeUrl', file('v2.pdf', pdf('Resume v2'))); await p.waitForFunction(() => /v2.pdf uploaded/.test(document.querySelector('.upload-field [role=status]').textContent)); await publish(p);
  const v = await openPage(env); await v.click('#resumeButton'); await v.waitForSelector('#resumePreview canvas'); assert.equal(await v.textContent('#resumeTitle'), 'Chandra Prakash — CV'); assert.match(await v.textContent('#resumeMeta'), /1 December 2026/);
  const [d] = await Promise.all([v.waitForEvent('download'), v.click('#resumeActions a')]); assert.equal(d.suggestedFilename(), 'v2.pdf'); await v.context().close();
});
test('profile, project with image, skill, education, achievement and internship reach the public page', async () => {
  const p = owner, png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await open(p, 'Profile'); await p.fill('#edit_headline', 'Draft headline'); await p.click('text=Save draft'); await msg(p, /Draft saved/); await p.fill('#edit_headline', 'Live headline'); await p.fill('#edit_github', 'github.com/me'); await publish(p);
  const add = async (section, fields, upload) => { await open(p, section); await p.click('#studioAdd'); for (const [k, v] of Object.entries(fields)) await p.fill('#edit_' + k, v); if (upload) { await p.setInputFiles(upload, file('shot.png', png, 'image/png')); await p.click('.crop .btn.p'); await p.waitForFunction(() => [...document.querySelectorAll('.upload-field [role=status]')].some(s => /uploaded/.test(s.textContent))); } await publish(p); };
  await add('Projects', { title: 'Test project', technologies: 'Python, NLP', repo: 'github.com/me/x' }, '#up_thumbnail'); await add('Skills', { name: 'Python', category: 'Languages', level: 'Advanced' }); await add('Education', { institution: 'Test college', startDate: '2024-08' }); await add('Achievements', { title: 'Test award' }); await add('Internships', { role: 'Test intern' });
  const v = await openPage(env); await v.waitForSelector('.project'); assert.equal(await v.textContent('#heroHeadline'), 'Live headline'); assert.equal(await v.locator('.meter .on').count(), 4);
  for (const [s, t] of [['#projectsList', 'Test project'], ['#educationList', 'August 2024'], ['#achievementsList', 'Test award'], ['#internshipsList', 'Test intern']]) assert.match(await v.textContent(s), new RegExp(t)); assert.deepEqual(v.problems, []); await v.context().close();
  assert.deepEqual(p.problems.filter(x => !/status of 400/.test(x)), []);
});
test('an expired session keeps unsaved text; session survives a reload', async () => {
  const p = owner; await open(p, 'Links'); await p.click('#studioAdd'); await p.fill('#edit_label', 'Keep me'); await p.fill('#edit_url', 'example.com'); await p.context().clearCookies(); await p.click('#studioEditor .btn.p'); await p.waitForSelector('#lf:not([hidden])');
  await p.fill('#pw', 'throwaway-test-password'); await p.click('#lf [type=submit]'); await p.waitForSelector('#studio:not([hidden])'); assert.equal(await p.inputValue('#edit_label'), 'Keep me'); await publish(p);
  await p.reload(); await p.click('#skip'); await p.waitForTimeout(1000); await p.click('#lk'); await p.waitForSelector('#studio:not([hidden])');
});
test('a file above the hosting request limit goes straight to storage and still previews', async () => {
  // bypassCSP only because the mock storage address is not https://*.supabase.co; the production policy allows that host.
  const p = await openPage(env, { bypassCSP: true }), big = Buffer.concat([pdf('Large certificate'), Buffer.alloc(5 * 1024 * 1024, 10)]), direct = []; p.on('request', r => { if (r.method() === 'PUT' && r.url().includes('/upload/sign/')) direct.push(r.url()); });
  await login(p); await open(p, 'Certificates'); await p.click('#studioAdd'); await p.setInputFiles('#up_documentUrl', file('large.pdf', big)); await p.waitForFunction(() => /uploaded/.test(document.querySelector('.upload-field [role=status]').textContent)); await p.waitForSelector('.upload-page canvas'); assert.equal(direct.length, 1);
  await p.fill('#edit_title', 'Large one'); await publish(p); await p.context().close();
});
