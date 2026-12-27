-- ADDITIVE ONLY. Complete setup of the contact inbox table: safe on its own, after 003, and when run again.
-- Nothing is dropped, emptied or overwritten. Messages already held in private storage are copied in by the server
-- the next time the owner opens the inbox; the stored originals are kept.
create table if not exists portfolio.owner_messages (
  id uuid primary key,
  name text not null,
  email text not null,
  subject text not null default '',
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'archived')),
  created_at timestamptz not null default now()
);
alter table portfolio.owner_messages add column if not exists submission_id uuid;
alter table portfolio.owner_messages add column if not exists category text not null default '';
alter table portfolio.owner_messages add column if not exists email_status text not null default 'off' check (email_status in ('off', 'pending', 'sent', 'failed'));
alter table portfolio.owner_messages add column if not exists email_error text not null default '';
alter table portfolio.owner_messages add column if not exists email_attempts integer not null default 0;
alter table portfolio.owner_messages add column if not exists email_id text not null default '';
alter table portfolio.owner_messages add column if not exists email_at timestamptz;
create unique index if not exists owner_messages_submission_idx on portfolio.owner_messages (submission_id);
create index if not exists owner_messages_status_created_idx on portfolio.owner_messages (status, created_at desc);
-- Visitors' personal data. RLS is on with no policies, and browser roles hold no privileges: visitors submit through the
-- server, and only the server's service role can read or change anything here.
alter table portfolio.owner_messages enable row level security;
revoke all on portfolio.owner_messages from anon, authenticated;
grant all on portfolio.owner_messages to service_role;
notify pgrst, 'reload schema';
