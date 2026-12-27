'use strict';
// Contact inbox. A message is { id, name, email, subject, message, status: 'new' | 'read' | 'archived', createdAt }.
const fs = require('fs'), path = require('path');
const STATUSES = ['new', 'read', 'archived'], BUCKET = 'portfolio-private';
const newest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));

function fileMessages(dir) {
  const f = path.join(dir, 'messages.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
  const write = m => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(m, null, 2)); fs.renameSync(f + '.tmp', f); };
  return {
    async add(m) { write([...read(), m]); },
    async list() { return read().sort(newest); },
    async unread() { return read().filter(m => m.status === 'new').length; },
    async setStatus(id, status) { const all = read(), m = all.find(x => x.id === id); if (!m) return false; m.status = status; write(all); return true; },
    async remove(id) { const all = read(); if (!all.some(m => m.id === id)) return false; write(all.filter(m => m.id !== id)); return true; },
    async ready() { return 'file'; }
  };
}

// rq(method, path, body, headers): PostgREST. sq(method, path, body, headers): Storage API. Both throw errors that carry .status.
function supabaseMessages(rq, sq) {
  const missing = e => e.status === 404;
  const json = (method, p, body) => sq(method, p, JSON.stringify(body), { 'Content-Type': 'application/json' });
  let table = null, checked = 0, bucket = false;
  // The answer "no table yet" is rechecked every minute, so the migration takes effect without a redeploy.
  async function hasTable() {
    if (table || (table === false && Date.now() - checked < 60000)) return table;
    try { await rq('GET', 'owner_messages?select=id&limit=1'); table = true; } catch (e) { if (!missing(e)) throw e; table = false; }
    checked = Date.now(); return table;
  }
  async function hasBucket() {
    if (bucket) return true;
    try { await sq('GET', `bucket/${BUCKET}`); return (bucket = true); } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; return false; }
  }
  async function ensureBucket() {
    if (await hasBucket()) return;
    try { await json('POST', 'bucket', { id: BUCKET, name: BUCKET, public: false, file_size_limit: 65536, allowed_mime_types: ['application/json'] }); }
    catch (e) { bucket = false; if (!await hasBucket()) throw e; }   // another instance may have created it first
    bucket = true;
  }
  // In storage the status is the folder name: an unread count needs one listing and no downloads.
  const names = async (status, search) => (await (await json('POST', `object/list/${BUCKET}`, { prefix: status, limit: 500, offset: 0, sortBy: { column: 'created_at', order: 'desc' }, ...(search ? { search } : {}) })).json()).filter(o => o.name && o.name.endsWith('.json')).map(o => o.name);
  async function locate(id) {
    if (!await hasBucket()) return null;
    for (const s of STATUSES) if ((await names(s, id)).includes(`${id}.json`)) return s;
    return null;
  }
  async function addToBucket(m) { await ensureBucket(); const { status, ...rest } = m; await json('POST', `object/${BUCKET}/${status}/${m.id}.json`, rest); }
  const q = encodeURIComponent;
  return {
    async add(m) {
      let tableError = null;
      try { if (await hasTable()) { await rq('POST', 'owner_messages', { id: m.id, name: m.name, email: m.email, subject: m.subject, message: m.message, status: m.status, created_at: m.createdAt }, { Prefer: 'return=minimal' }); return; } } catch (e) { tableError = e; }
      if (tableError) console.error('Message table unavailable, using private storage:', tableError.message);
      await addToBucket(m);
    },
    async list() {
      const out = [];
      if (await hasTable()) for (const r of await rq('GET', 'owner_messages?select=id,name,email,subject,message,status,created_at&order=created_at.desc&limit=500')) out.push({ id: r.id, name: r.name, email: r.email, subject: r.subject, message: r.message, status: r.status, createdAt: r.created_at });
      if (await hasBucket()) {
        const files = (await Promise.all(STATUSES.map(async s => (await names(s)).map(n => [s, n])))).flat();
        for (let i = 0; i < files.length; i += 12) out.push(...await Promise.all(files.slice(i, i + 12).map(async ([status, n]) => ({ ...await (await sq('GET', `object/${BUCKET}/${status}/${n}`)).json(), status }))));
      }
      return [...new Map(out.map(m => [m.id, m])).values()].sort(newest);
    },
    async unread() {
      const [a, b] = await Promise.all([hasTable().then(t => t ? rq('GET', 'owner_messages?status=eq.new&select=id&limit=500') : []), hasBucket().then(x => x ? names('new') : [])]);
      return a.length + b.length;
    },
    async setStatus(id, status) {
      if (await hasTable()) { const row = await rq('GET', `owner_messages?id=eq.${q(id)}&select=id`); if (row.length) { await rq('PATCH', `owner_messages?id=eq.${q(id)}`, { status }, { Prefer: 'return=minimal' }); return true; } }
      const at = await locate(id); if (!at) return false;
      if (at !== status) await json('POST', 'object/move', { bucketId: BUCKET, sourceKey: `${at}/${id}.json`, destinationKey: `${status}/${id}.json` });
      return true;
    },
    async remove(id) {
      if (await hasTable()) { const row = await rq('GET', `owner_messages?id=eq.${q(id)}&select=id`); if (row.length) { await rq('DELETE', `owner_messages?id=eq.${q(id)}`); return true; } }
      const at = await locate(id); if (!at) return false;
      await sq('DELETE', `object/${BUCKET}/${at}/${id}.json`); return true;
    },
    // Where the next message will be stored. Prepares the private bucket when the table does not exist yet.
    async ready() { if (await hasTable()) return 'database'; await ensureBucket(); return 'private-storage'; }
  };
}
module.exports = { STATUSES, fileMessages, supabaseMessages };
