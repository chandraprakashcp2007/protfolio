'use strict';
// Runs the real migrations in a real PostgreSQL (PGlite, in memory) and checks who can read what.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const sql = n => fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', fs.readdirSync(path.join(__dirname, '..', 'supabase', 'migrations')).find(f => f.startsWith(n))), 'utf8');
// Supabase also gives its browser roles broad default privileges; the test does the same so the migrations have to stand up to it.
const setup = `create role anon; create role authenticated; create role service_role bypassrls; create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`;
const as = async (db, role, q) => { await db.exec('set role ' + role); try { return (await db.query(q)).rows; } finally { await db.exec('reset role'); } };
test('migrations apply in order, twice, keep existing rows and lock out browser roles', async () => {
  const db = new PGlite(); await db.exec(setup); await db.exec(sql('001')); await db.exec(`insert into portfolio.owner_site_content(id,data) values (1,'{"intro":"keep me"}')`); await db.exec(sql('002')); await db.exec(sql('003'));
  await db.exec(`insert into portfolio.owner_messages(id,name,email,message) values ('11111111-1111-4111-8111-111111111111','A','a@b.co','Hi')`);
  for (const n of ['001', '002', '003', '004', '004']) await db.exec(sql(n));
  assert.equal((await db.query('select data from portfolio.owner_site_content')).rows[0].data.intro, 'keep me'); assert.deepEqual((await db.query('select message, status, email_status, email_attempts from portfolio.owner_messages')).rows, [{ message: 'Hi', status: 'new', email_status: 'off', email_attempts: 0 }]);
  const tables = (await db.query(`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='portfolio' and c.relkind='r'`)).rows; assert.equal(tables.length, 6); assert.ok(tables.every(t => t.relrowsecurity)); assert.equal((await db.query(`select 1 from pg_policies where schemaname='portfolio'`)).rows.length, 0);
  for (const role of ['anon', 'authenticated']) for (const t of tables) await assert.rejects(as(db, role, `select * from portfolio.${t.relname}`), /permission denied/);
  // Even if someone grants the browser roles access by mistake, row level security still hides every row and blocks writes.
  await db.exec('grant usage on schema portfolio to anon, authenticated; grant all on all tables in schema portfolio to anon, authenticated'); for (const role of ['anon', 'authenticated']) { for (const t of tables) assert.equal((await as(db, role, `select * from portfolio.${t.relname}`)).length, 0); await assert.rejects(as(db, role, `insert into portfolio.owner_messages(id,name,email,message) values (gen_random_uuid(),'x','x@y.z','spam')`), /row-level security/); }
  assert.equal((await as(db, 'service_role', 'select * from portfolio.owner_messages')).length, 1); await db.close();
});
test('004 alone creates the inbox; the database itself refuses duplicates and unknown states', async () => {
  const db = new PGlite(); await db.exec(setup); await db.exec(sql('001')); await db.exec(sql('004')); const add = (sub, status = 'pending') => as(db, 'service_role', `insert into portfolio.owner_messages(id,submission_id,name,email,message,email_status) values (gen_random_uuid(),'${sub}','A','a@b.co','Hi','${status}')`), sub = '22222222-2222-4222-8222-222222222222';
  await add(sub); await assert.rejects(add(sub), /duplicate key/); await assert.rejects(add('33333333-3333-4333-8333-333333333333', 'delivered'), /check constraint/); await db.close();
});
