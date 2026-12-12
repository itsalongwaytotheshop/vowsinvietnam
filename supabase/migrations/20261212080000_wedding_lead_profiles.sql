-- Unified couple lead profile. One row per couple, fed by Linh (WhatsApp/SMS), the /enquire
-- form and the /calculator. Designed so William, a planner, or an AI can recall a couple's
-- whole brief in one query. Service role only: RLS on with no anon/authenticated policies.
create table if not exists public.wedding_lead_profiles (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  email text check (email is null or (email = lower(email) and char_length(email) between 3 and 320)),
  couple_names text check (couple_names is null or char_length(couple_names) <= 300),
  origin_country text check (origin_country is null or char_length(origin_country) <= 200),
  preferred_destination text check (preferred_destination is null or char_length(preferred_destination) <= 300),
  approximate_date text check (approximate_date is null or char_length(approximate_date) <= 120),
  guest_count integer check (guest_count is null or guest_count between 0 and 5000),
  budget_range text check (budget_range is null or char_length(budget_range) <= 120),
  currency text check (currency is null or char_length(currency) <= 10),
  planning_mode text not null default 'undecided'
    check (planning_mode in ('full_planner', 'diy_self_book', 'hybrid', 'undecided')),
  ceremony_type text check (ceremony_type is null or char_length(ceremony_type) <= 200),
  notes text check (notes is null or char_length(notes) <= 8000),
  source_channels text[] not null default '{}',
  whatsapp_contact_id uuid references public.whatsapp_contacts (id) on delete set null,
  handoff_status text not null default 'collecting'
    check (handoff_status in ('collecting', 'ready_for_handoff', 'handed_off', 'archived')),
  planner_summary text check (planner_summary is null or char_length(planner_summary) <= 2000),
  profile_json jsonb not null default '{}'::jsonb
);

comment on table public.wedding_lead_profiles is
  'One profile per couple across WhatsApp, SMS, /enquire and /calculator. Service role only. Use for planner handoff.';
comment on column public.wedding_lead_profiles.planning_mode is
  'full_planner = wants a local planner to handle everything; diy_self_book = building it themselves and booking their own vendors; hybrid = a mix; undecided.';
comment on column public.wedding_lead_profiles.source_channels is
  'Every touchpoint seen: whatsapp, sms, web_enquire, calculator.';
comment on column public.wedding_lead_profiles.profile_json is
  'Extensible detail: raw form fields, guest range, calculator snapshot, partner name, etc.';

create unique index if not exists wedding_lead_profiles_phone_key
  on public.wedding_lead_profiles (phone) where phone is not null;
create unique index if not exists wedding_lead_profiles_email_key
  on public.wedding_lead_profiles (email) where email is not null;
create index if not exists wedding_lead_profiles_updated_at_idx
  on public.wedding_lead_profiles (updated_at desc);
create index if not exists wedding_lead_profiles_handoff_status_idx
  on public.wedding_lead_profiles (handoff_status);
create index if not exists wedding_lead_profiles_whatsapp_contact_idx
  on public.wedding_lead_profiles (whatsapp_contact_id) where whatsapp_contact_id is not null;

create or replace function public.wedding_lead_profiles_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists wedding_lead_profiles_set_updated_at on public.wedding_lead_profiles;
create trigger wedding_lead_profiles_set_updated_at
  before update on public.wedding_lead_profiles
  for each row
  execute function public.wedding_lead_profiles_set_updated_at();

revoke all on function public.wedding_lead_profiles_set_updated_at() from public, anon, authenticated;
grant execute on function public.wedding_lead_profiles_set_updated_at() to service_role;

alter table public.wedding_lead_profiles enable row level security;

revoke all on table public.wedding_lead_profiles from anon, authenticated;
grant select, insert, update, delete on table public.wedding_lead_profiles to service_role;
