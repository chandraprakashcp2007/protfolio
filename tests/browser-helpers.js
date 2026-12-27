'use strict';
// Starts the real server with mocked Supabase and Resend, and an installed Chrome or Edge.
const { spawn } = require('node:child_process'), http = require('node:http'), path = require('node:path');
const mock = require('./mock-supabase');
const PW = 'throwaway-test-password';
function pdf(text, pages = 1) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  for (let i = 0; i < pages; i++) { const s = `0.93 0.93 0.9 rg 0 0 842 595 re f 0.88 0.02 0 rg 40 40 762 12 re f 0.1 g BT /F1 40 Tf 90 320 Td (${text}) Tj ET`; objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); }
  let out = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = out.length;
  return Buffer.from(out + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`);
}
async function start(port) {
  const db = await mock(port + 1, 'key'), mails = [], state = { failMail: false, refused: 0 };
  const resend = http.createServer((q, r) => { let d = ''; q.on('data', c => d += c); q.on('end', () => { if (state.failMail) { state.refused++; r.writeHead(500); return r.end('{}'); } mails.push(JSON.parse(d)); r.writeHead(200, { 'Content-Type': 'application/json' }); r.end('{"id":"m1"}'); }); });
  await new Promise(r => resend.listen(port + 2, '127.0.0.1', r));
  const app = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: port, SUPABASE_URL: `http://127.0.0.1:${port + 1}`, SUPABASE_SERVICE_ROLE_KEY: 'key', OWNER_PASSWORD: PW, OWNER_PASSWORD_HASH: '', SESSION_SECRET: 'e'.repeat(40), NODE_ENV: 'test', RESEND_API_KEY: 're_x', RESEND_API_BASE: `http://127.0.0.1:${port + 2}`, CONTACT_TO_EMAIL: 'owner@example.com' } });
  await new Promise(r => app.stdout.once('data', r));
  const { chromium } = require('playwright-core');
  let browser; for (const channel of ['chrome', 'msedge']) { try { browser = await chromium.launch({ channel }); break; } catch (e) { if (channel === 'msedge') throw e; } }
  return { base: `http://localhost:${port}`, browser, mails, state, async stop() { await browser.close(); app.kill(); resend.close(); db.close(); } };
}
async function openPage(env, options = {}) {
  const ctx = await env.browser.newContext({ viewport: { width: 1440, height: 900 }, ...options }), page = await ctx.newPage(), problems = [];
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', e => problems.push('pageerror: ' + e.message)); page.on('dialog', d => d.accept());
  page.setDefaultTimeout(10000); page.problems = problems; await page.goto(env.base); await page.click('#skip'); await page.waitForFunction(() => getComputedStyle(document.getElementById('intro')).visibility === 'hidden');
  return page;
}
async function login(page) { await page.click('#lk'); await page.fill('#pw', PW); await page.click('#lf [type=submit]'); await page.waitForSelector('#studio:not([hidden])'); }
module.exports = { start, openPage, login, pdf, PW };
