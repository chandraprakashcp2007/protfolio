-- ADDITIVE ONLY: touches nothing outside the "portfolio" schema and never alters MemoryOS tables.
-- Uses distinct table names (owner_*) so it cannot collide with any existing portfolio tables/functions.
create schema if not exists portfolio;

create table if not exists portfolio.owner_site_content (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists portfolio.owner_sessions (
  id text primary key,                 -- SHA-256 of the session token (the raw token only lives in the owner's cookie)
  csrf text not null,
  expires_at timestamptz not null
);
create table if not exists portfolio.owner_login_attempts (
  ip text primary key,
  n int not null default 0,
  reset_at timestamptz not null
);

-- Lock the tables down: RLS on with NO policies means anon/authenticated roles get nothing; only the service role (server-side) can access.
alter table portfolio.owner_site_content enable row level security;
alter table portfolio.owner_sessions enable row level security;
alter table portfolio.owner_login_attempts enable row level security;
grant usage on schema portfolio to service_role;
grant all on all tables in schema portfolio to service_role;
-- Then in Supabase Dashboard: Project Settings -> API -> "Exposed schemas": add "portfolio" (otherwise PostgREST returns 406).
