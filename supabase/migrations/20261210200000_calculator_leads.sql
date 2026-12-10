-- Wedding calculator email-gate leads.
-- Production already has public.calculator_leads with these columns.
-- CREATE TABLE IF NOT EXISTS is a no-op there. On a fresh database it
-- creates the same table. This file does not add, drop, or retype columns.
--
-- RLS stays on. There are no policies, so anon and authenticated cannot
-- read or write rows. The API inserts with the service role, which bypasses RLS.

create table if not exists public.calculator_leads (
  id uuid primary key default gen_random_uuid(),
  name text,
  email text not null,
  marketing_opt_in boolean default false,
  estimate jsonb,
  destination text,
  guests integer,
  month text,
  user_agent text,
  created_at timestamptz default now()
);

alter table public.calculator_leads enable row level security;

revoke all on table public.calculator_leads from anon, authenticated;
