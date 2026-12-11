-- Record of the schema already applied on the hosted project
-- https://xfskibaipxvjtyjlkmex.supabase.co
-- Do not re-run this against that project.
--
-- public.calculator_leads already exists and is service-role only.
-- The calculator flow owns it. This file does not create or alter it.

-- Members-only wedding vendor listings.
-- Authenticated users may read every row. Anon has no access.
-- Writes are service role only (no insert, update, or delete policy).

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  category text,
  subcategory text,
  city text,
  region text,
  province text,
  country text not null default 'Vietnam',
  description text,
  services text[] not null default '{}',
  languages text[] not null default '{}',
  english_speaking boolean not null default false,
  price_tier text,
  price_notes text,
  website text,
  email text,
  phone text,
  whatsapp text,
  instagram text,
  facebook text,
  address text,
  lat double precision,
  lng double precision,
  source_urls text[] not null default '{}',
  source_notes text,
  verified boolean not null default false,
  last_checked date,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.vendors is
  'Wedding vendor listings. Authenticated select only. Writes are service role only.';

create index vendors_category_idx on public.vendors (category);
create index vendors_city_idx on public.vendors (city);
create index vendors_region_idx on public.vendors (region);
create index vendors_province_idx on public.vendors (province);
create index vendors_price_tier_idx on public.vendors (price_tier);
create index vendors_english_speaking_idx on public.vendors (english_speaking);
create index vendors_updated_at_idx on public.vendors (updated_at desc);

create or replace function public.vendors_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

create trigger vendors_set_updated_at
  before update on public.vendors
  for each row
  execute function public.vendors_set_updated_at();

revoke all on function public.vendors_set_updated_at() from public, anon, authenticated;
grant execute on function public.vendors_set_updated_at() to service_role;

alter table public.vendors enable row level security;

revoke all on table public.vendors from public, anon, authenticated;
grant select on table public.vendors to authenticated;
grant select, insert, update, delete on table public.vendors to service_role;

create policy vendors_select_authenticated
  on public.vendors
  for select
  to authenticated
  using (true);

-- Acceptance of a named terms version. Members insert and read only their own rows.
-- A new version is a new row, so a material terms change can require acceptance again.

create table public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  terms_version text not null,
  accepted_at timestamptz not null default now(),
  user_agent text
);

comment on table public.terms_acceptances is
  'Which directory terms version a member accepted, and when.';

create index terms_acceptances_user_version_idx
  on public.terms_acceptances (user_id, terms_version);

alter table public.terms_acceptances enable row level security;

revoke all on table public.terms_acceptances from public, anon, authenticated;
grant select, insert on table public.terms_acceptances to authenticated;
grant select, insert, update, delete on table public.terms_acceptances to service_role;

create policy terms_acceptances_select_own
  on public.terms_acceptances
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy terms_acceptances_insert_own
  on public.terms_acceptances
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);
