-- ADDITIVE ONLY: one new table for contact messages. Nothing existing is changed.
-- Until this is applied the server keeps messages in the private storage bucket "portfolio-private";
-- the inbox shows messages from both places, so applying it later loses nothing.
create table if not exists portfolio.owner_messages (
  id uuid primary key,
  name text not null,
  email text not null,
  subject text not null default '',
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'archived')),
  created_at timestamptz not null default now()
);
create index if not exists owner_messages_status_created_idx on portfolio.owner_messages (status, created_at desc);
-- Visitors' personal data: RLS on with no policies, so only the server's service role can read or write it.
alter table portfolio.owner_messages enable row level security;
grant all on portfolio.owner_messages to service_role;
notify pgrst, 'reload schema';
