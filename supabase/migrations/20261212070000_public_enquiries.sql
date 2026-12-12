-- Public /enquire form submissions. Written only by the server route /api/enquire-lead
-- with the service role; RLS is on with no anon/authenticated policies, so the table is
-- not readable or writable from the browser.
create table if not exists public.public_enquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  partner_name text check (partner_name is null or char_length(partner_name) <= 200),
  email text not null check (char_length(email) between 3 and 320),
  phone text check (phone is null or char_length(phone) <= 60),
  country text not null check (char_length(country) between 1 and 120),
  destinations text[] not null default '{}',
  wedding_date text check (wedding_date is null or char_length(wedding_date) <= 120),
  guests text check (guests is null or char_length(guests) <= 60),
  budget text check (budget is null or char_length(budget) <= 60),
  ceremony_style text check (ceremony_style is null or char_length(ceremony_style) <= 120),
  message text check (message is null or char_length(message) <= 5000),
  calculator_summary text check (calculator_summary is null or char_length(calculator_summary) <= 4000),
  consent boolean not null default false check (consent),
  source_url text check (source_url is null or char_length(source_url) <= 1000),
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  status text not null default 'new' check (status in ('new', 'contacted', 'introduced', 'closed', 'spam'))
);

create index if not exists public_enquiries_created_at_idx on public.public_enquiries (created_at desc);
create index if not exists public_enquiries_email_idx on public.public_enquiries (lower(email));

alter table public.public_enquiries enable row level security;

revoke all on table public.public_enquiries from anon, authenticated;
grant select, insert, update, delete on table public.public_enquiries to service_role;
