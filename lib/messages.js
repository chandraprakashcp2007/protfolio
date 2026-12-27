'use strict';
// Contact inbox. A message: { id, submissionId, name, email, subject, category, message, status, createdAt,
//   emailStatus: 'off' | 'pending' | 'sent' | 'failed', emailError, emailAttempts, emailId, emailAt }
// add() resolves only after the message has been read back, with { duplicate: true } when that submission is already stored.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const STATUSES = ['new', 'read', 'archived'], BUCKET = 'portfolio-private', LIMIT = 500;
const newest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
const defaults = m => ({ submissionId: null, subject: '', category: '', emailStatus: 'off', emailError: '', emailAttempts: 0, emailId: '', emailAt: null, ...m });
// The same submission always gets the same id, so sending it twice can never store it twice. Visitors cannot choose ids.
function idFor(submissionId) {
  const h = crypto.createHash('sha256').update('cp-message:' + submissionId.toLowerCase()).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function fileMessages(dir) {
  const f = path.join(dir, 'messages.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
  const write = m => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(m, null, 2)); fs.renameSync(f + '.tmp', f); };
  return {
    async add(m) { const all = read(); if (all.some(x => x.id === m.id)) return { duplicate: true }; write([...all, m]); if (!read().some(x => x.id === m.id)) throw new Error('the message was not written'); return { duplicate: false }; },
    async get(id) { const m = read().find(x => x.id === id); return m ? defaults(m) : null; },
    async list() { return read().map(defaults).sort(newest); },
    async unread() { return read().filter(m => m.status === 'new').length; },
    async update(id, patch) { const all = read(), m = all.find(x => x.id === id); if (!m) return false; Object.assign(m, patch); write(all); return true; },
    async remove(id) { const all = read(); if (!all.some(m => m.id === id)) return false; write(all.filter(m => m.id !== id)); return true; },
    async ready() { return 'file'; }, async verifyWrite() { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); }
  };
}

const COLUMNS = { id: 'id', name: 'name', email: 'email', subject: 'subject', message: 'message', status: 'status', createdAt: 'created_at' };
const DELIVERY = { submissionId: 'submission_id', category: 'category', emailStatus: 'email_status', emailError: 'email_error', emailAttempts: 'email_attempts', emailId: 'email_id', emailAt: 'email_at' };

// rq(method, path, body, headers): PostgREST. sq(method, path, body, headers): Storage API. Both throw errors that carry .status.
function supabaseMessages(rq, sq) {
  const q = encodeURIComponent, json = (method, p, body, h) => sq(method, p, JSON.stringify(body), { 'Content-Type': 'application/json', ...h });
  let table = null, checked = 0, bucket = false, verified = 0;
  // 'full' (migration 004), 'basic' (003 only) or false. Anything but 'full' is rechecked every minute, so a migration takes effect without a redeploy.
  async function level() {
    if (table === 'full' || (table !== null && Date.now() - checked < 60000)) return table;
    try { await rq('GET', 'owner_messages?select=id,submission_id,email_status&limit=1'); table = 'full'; } catch (e) {
      if (e.status === 400) table = 'basic'; else if (e.status === 404) table = false; else throw e;
    }
    checked = Date.now(); return table;
  }
  const columns = () => table === 'full' ? { ...COLUMNS, ...DELIVERY } : COLUMNS;
  const toRow = m => Object.fromEntries(Object.entries(columns()).filter(([k]) => m[k] !== undefined).map(([k, c]) => [c, m[k]]));
  const fromRow = r => defaults(Object.fromEntries(Object.entries(columns()).map(([k, c]) => [k, r[c]])));
  const select = () => 'select=' + Object.values(columns()).join(',');
  async function row(id) { if (!await level()) return null; const r = await rq('GET', `owner_messages?id=eq.${q(id)}&${select()}`); return r[0] ? fromRow(r[0]) : null; }

  async function hasBucket() {
    if (bucket) return true;
    try { await sq('GET', `bucket/${BUCKET}`); return (bucket = true); } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; return false; }
  }
  async function ensureBucket() {
    if (await hasBucket()) return;
    try { await json('POST', 'bucket', { id: BUCKET, name: BUCKET, public: false, file_size_limit: 65536, allowed_mime_types: ['application/json'] }); }
    catch (e) { if (!await hasBucket()) throw e; }   // another instance may have created it first
    bucket = true;
  }
  // In storage the status is the folder name: an unread count needs one listing and no downloads.
  const names = async (status, search) => (await (await json('POST', `object/list/${BUCKET}`, { prefix: status, limit: LIMIT, offset: 0, sortBy: { column: 'created_at', order: 'desc' }, ...(search ? { search } : {}) })).json()).filter(o => o.name && o.name.endsWith('.json')).map(o => o.name);
  const open = async (status, name) => defaults({ ...await (await sq('GET', `object/${BUCKET}/${status}/${name}`)).json(), status });
  async function locate(id) {
    if (!await hasBucket()) return null;
    const found = await Promise.all(STATUSES.map(s => names(s, id))), i = found.findIndex(n => n.includes(`${id}.json`)); return i < 0 ? null : STATUSES[i];
  }
  const write = (m, upsert) => { const { status, ...rest } = m; return json('POST', `object/${BUCKET}/${status}/${m.id}.json`, rest, { 'x-upsert': String(!!upsert) }); };
  async function get(id) { const r = await row(id); if (r) return r; const at = await locate(id); return at ? open(at, `${id}.json`) : null; }
  const move = (from, to) => json('POST', 'object/move', { bucketId: BUCKET, sourceKey: from, destinationKey: to });

  // Copies messages from private storage into the table. A storage file leaves the inbox folders only after its row was read back, and is kept under moved/.
  async function adopt(files) {
    for (const [status, name] of files.slice(0, 50)) try {
      const m = await open(status, name); await rq('POST', 'owner_messages', toRow(m), { Prefer: 'resolution=ignore-duplicates,return=minimal' });
      if ((await row(m.id))?.message === m.message) await move(`${status}/${name}`, `moved/${status}-${name}`);
    } catch (e) { console.error('A stored message could not be copied to the table yet:', e.message); }
  }
  return {
    get,
    async add(m) {
      if (await get(m.id)) return { duplicate: true };
      let stored = false;
      try { if (await level()) { await rq('POST', 'owner_messages', toRow(m), { Prefer: 'return=minimal' }); stored = true; } }
      catch (e) { if (e.status === 409) return { duplicate: true }; console.error('Message table unavailable, using private storage:', e.message); }
      if (!stored) { await ensureBucket(); try { await write(m); } catch (e) { if ((e.status === 400 || e.status === 409) && await locate(m.id)) return { duplicate: true }; throw e; } }
      const back = stored ? await row(m.id) : await open(m.status, `${m.id}.json`);
      if (back?.message !== m.message) throw new Error('the message could not be read back after saving');
      return { duplicate: false };
    },
    async list() {
      const out = []; const has = await level(); let files = [];
      if (await hasBucket()) files = (await Promise.all(STATUSES.map(async s => (await names(s)).map(n => [s, n])))).flat();
      if (has === 'full' && files.length) { await adopt(files); files = (await Promise.all(STATUSES.map(async s => (await names(s)).map(n => [s, n])))).flat(); }
      if (has) out.push(...(await rq('GET', `owner_messages?${select()}&order=created_at.desc&limit=${LIMIT}`)).map(fromRow));
      for (let i = 0; i < files.length; i += 12) out.push(...await Promise.all(files.slice(i, i + 12).map(([s, n]) => open(s, n))));
      return [...new Map(out.map(m => [m.id, m])).values()].sort(newest);
    },
    async unread() {
      const [a, b] = await Promise.all([level().then(t => t ? rq('GET', `owner_messages?status=eq.new&select=id&limit=${LIMIT}`) : []), hasBucket().then(x => x ? names('new') : [])]);
      return new Set([...a.map(r => r.id), ...b.map(n => n.slice(0, -5))]).size;
    },
    async update(id, patch) {
      if (await row(id)) { const body = toRow(patch); if (Object.keys(body).length) await rq('PATCH', `owner_messages?id=eq.${q(id)}`, body, { Prefer: 'return=minimal' }); return true; }
      const at = await locate(id); if (!at) return false; const { status = at, ...rest } = patch;
      if (Object.keys(rest).length) await write({ ...await open(at, `${id}.json`), ...rest, status: at }, true);
      if (status !== at) await move(`${at}/${id}.json`, `${status}/${id}.json`);
      return true;
    },
    async remove(id) {
      if (await row(id)) { await rq('DELETE', `owner_messages?id=eq.${q(id)}`); return true; }
      const at = await locate(id); if (!at) return false;
      await sq('DELETE', `object/${BUCKET}/${at}/${id}.json`); return true;
    },
    // Where the next message will be stored. Prepares the private bucket when the table does not exist yet.
    async ready() { const t = await level(); if (t) return t === 'full' ? 'database' : 'database-basic'; await ensureBucket(); return 'private-storage'; },
    // Proves that writing works without creating a message: an update that matches no row, or a small file outside the inbox folders.
    async verifyWrite() {
      if (Date.now() - verified < 600000) return;
      if (await level()) await rq('PATCH', 'owner_messages?id=eq.00000000-0000-4000-8000-000000000000', { status: 'read' }, { Prefer: 'return=minimal' });
      else {
        const p = `object/${BUCKET}/probe/${crypto.randomUUID()}.json`, stamp = crypto.randomUUID(); await json('POST', p, { stamp });
        const back = await (await sq('GET', p)).json(); await sq('DELETE', p); if (back.stamp !== stamp) throw new Error('a test file could not be read back');
      }
      verified = Date.now();
    }
  };
}
module.exports = { STATUSES, LIMIT, idFor, fileMessages, supabaseMessages };
