'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { COLLECTIONS, PROFILE, normalizeUrl, validateRecord, validatePatch, validateContact, cleanFilename } = require('../lib/validation');
const rejects = (fn, re, field) => assert.throws(fn, e => { assert.equal(e.name, 'ValidationError'); assert.match(e.message, re); if (field) assert.equal(e.field, field); return true; });

test('URLs: pasted forms are normalised to safe https addresses', () => {
  for (const [input, want] of [
    ['', ''], ['   ', ''], ['https://github.com/me', 'https://github.com/me'], ['github.com/me', 'https://github.com/me'], ['  www.linkedin.com/in/me/  ', 'https://www.linkedin.com/in/me/'],
    ['//example.com/a', 'https://example.com/a'], ['example.com:8443/x', 'https://example.com:8443/x'], ['HTTPS://Example.com/A', 'https://example.com/A'],
    ['https://www.linkedin.com/in/x?utm_source=share_via&utm_content=profile', 'https://www.linkedin.com/in/x?utm_source=share_via&utm_content=profile'],
    ['https://example.com/a "quoted" name', 'https://example.com/a%20%22quoted%22%20name'], ['https://example.com/தமிழ்', 'https://example.com/%E0%AE%A4%E0%AE%AE%E0%AE%BF%E0%AE%B4%E0%AF%8D'],
    ['https://münchen.de/', 'https://xn--mnchen-3ya.de/'], ["https://example.com/it's?q={\"a\":1}#frag", "https://example.com/it's?q={%22a%22:1}#frag"]
  ]) { assert.equal(normalizeUrl(input), want, input); assert.equal(normalizeUrl(want), want, 'stable: ' + want); }
});
test('URLs: unsafe or broken addresses are rejected with a readable reason', () => {
  rejects(() => normalizeUrl('javascript:alert(1)', 'GitHub URL', 'github'), /GitHub URL: "javascript:" links are not allowed/, 'github');
  rejects(() => normalizeUrl('java\nscript:alert(1)'), /not|full domain/);
  for (const bad of ['data:text/html,x', 'file:///c:/x', 'ftp://example.com', 'vbscript:x', 'mailto:a@b.co']) rejects(() => normalizeUrl(bad), /not allowed/);
  rejects(() => normalizeUrl('http://example.com'), /starts with https/);
  rejects(() => normalizeUrl('https://user:pw@example.com'), /remove the username/);
  rejects(() => normalizeUrl('me@example.com'), /contact email field/);
  for (const bad of ['hello', 'https://', 'https://exa mple.com', 'https://localhost']) rejects(() => normalizeUrl(bad), /valid web address|full domain/);
});
test('Text keeps quotes, emoji and Unicode; strips characters the database rejects', () => {
  const v = validateRecord(COLLECTIONS.projects, { title: ' "Smart" \\ O\'Brien 🚀 தமிழ்\u0000\ud800 ', description: 'line 1\r\nline 2\t{"json":true}' });
  assert.equal(v.title, '"Smart" \\ O\'Brien 🚀 தமிழ்\ufffd'); assert.equal(v.description, 'line 1\nline 2\t{"json":true}');
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
});
test('Every collection rejects wrong types, missing required fields and oversize values', () => {
  for (const [section, schema] of Object.entries(COLLECTIONS)) {
    const required = Object.keys(schema).find(k => schema[k].required);
    rejects(() => validateRecord(schema, {}), /required/, required);
    rejects(() => validateRecord(schema, { [required]: { a: 1 } }), /must be text/, required);
    rejects(() => validateRecord(schema, { [required]: 'x'.repeat(5001) }), /too long|web address|full domain/, required);
    for (const bad of [null, [], 'text', 5]) rejects(() => validateRecord(schema, bad), /JSON object/, undefined, section);
  }
});
test('Records keep unspecified fields; patches return only what was supplied', () => {
  assert.equal(validateRecord(COLLECTIONS.skills, { level: 'Advanced' }, { name: 'Python', category: 'Code' }).name, 'Python');
  assert.deepEqual(validatePatch(PROFILE, { resumeTitle: 'CV' }), { resumeTitle: 'CV' });
  rejects(() => validatePatch(PROFILE, { email: 'nope' }), /valid contact email/, 'email');
  rejects(() => validatePatch(PROFILE, { resumeMediaId: 'nope' }), /invalid file reference/, 'resumeMediaId');
});
test('Gallery, contact and filenames', () => {
  const id = '/api/media/file/11111111-1111-4111-8111-111111111111';
  assert.equal(validateRecord(COLLECTIONS.projects, { title: 'x', images: `${id}\r\n\r\nexample.com/a.png` }).images, `${id}\nhttps://example.com/a.png`);
  rejects(() => validateRecord(COLLECTIONS.projects, { title: 'x', images: 'javascript:1' }), /not allowed/, 'images');
  assert.equal(validateContact({ name: 'A\r\nBcc: x@y.z', email: 'a@b.co', message: 'Hello there, friend' }).name, 'A Bcc: x@y.z');
  rejects(() => validateContact({ name: 'A', email: 'a@b.co>,<x@y.z', message: 'Hello there, friend' }), /valid contact email/, 'email');
  assert.equal(validateContact({ name: 'A', email: 'a@b.co', message: ' Hi ' }).message, 'Hi'); rejects(() => validateContact({ name: 'A', email: 'a@b.co', message: ' \n ' }), /required/, 'message');
  assert.equal(cleanFilename('..\\..\\etc/my "résumé".pdf', 'pdf'), 'my "résumé".pdf'); assert.equal(cleanFilename('', 'pdf'), 'upload.pdf');
});
