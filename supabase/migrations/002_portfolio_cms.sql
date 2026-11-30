-- Additive CMS schema. Existing owner_site_content rows are retained unchanged.
-- All writes are made by the server using its service-role key; browser roles get no table policies.
create table if not exists portfolio.owner_portfolio_items (
  id uuid primary key,
  section text not null check (section in ('projects', 'certificates', 'internships', 'skills', 'education', 'achievements', 'socialLinks')),
  data jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  sort_order integer not null default 0 check (sort_order >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists owner_portfolio_items_section_order_idx
  on portfolio.owner_portfolio_items (section, sort_order, updated_at);

create table if not exists portfolio.owner_media_assets (
  id uuid primary key,
  filename text not null,
  object_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now()
);

alter table portfolio.owner_portfolio_items enable row level security;
alter table portfolio.owner_media_assets enable row level security;
grant all on portfolio.owner_portfolio_items, portfolio.owner_media_assets to service_role;

-- Dedicated public-read bucket. Upload, replace, and delete operations use the server-only
-- service-role key; no browser upload policy is created.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portfolio-public', 'portfolio-public', true, 15728640,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
