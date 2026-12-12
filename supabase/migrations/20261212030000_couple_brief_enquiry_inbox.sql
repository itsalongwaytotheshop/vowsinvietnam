-- 20261212030000_couple_brief_enquiry_inbox.sql
-- Couple wedding brief + unified enquiry inbox (vendor replies via enquiry+<token>@reply.vowsinvietnam.com relay).
-- From VOW-20 draft Part 5. Idempotent. Inbound vendor messages are written only by the service-role webhook.

begin;

create table if not exists public.couple_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  partner_names text,
  contact_email text,
  phone text,
  date_from date, date_to date, date_flexibility text, season text,
  regions text[],
  guest_count int, guests_from_au int,
  budget_aud_min int, budget_aud_max int,
  ceremony_type text check (ceremony_type in ('symbolic','legal','both')),
  style_tags text[], notes text, booked_categories text[],
  consent_share_brief boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.enquiry_threads (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couple_profiles (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  category_key text,
  thread_token_hash text not null unique,
  status text not null default 'draft'
    check (status in ('draft','sent','delivered','replied','shortlisted','quoted','booked','declined','archived')),
  brief_snapshot jsonb not null,
  subject text,
  channel text not null default 'email' check (channel in ('email','whatsapp')),
  last_message_at timestamptz,
  couple_unread int not null default 0, vendor_unread int not null default 0,
  vendor_first_reply_at timestamptz,
  created_at timestamptz not null default now(),
  unique (couple_id, vendor_id, category_key)
);
create index if not exists enquiry_threads_couple_idx on public.enquiry_threads (couple_id, status);
create index if not exists enquiry_threads_vendor_idx on public.enquiry_threads (vendor_id, status);

create table if not exists public.enquiry_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.enquiry_threads (id) on delete cascade,
  direction text not null check (direction in ('couple_to_vendor','vendor_to_couple','system')),
  body_text text, body_html_sanitised text,
  attachments jsonb not null default '[]'::jsonb,
  channel text not null default 'email',
  provider_message_id text, message_id_header text,
  auth_results jsonb,
  flagged boolean not null default false, flag_reason text,
  created_at timestamptz not null default now(),
  unique (thread_id, message_id_header)
);
create index if not exists enquiry_messages_thread_idx on public.enquiry_messages (thread_id, created_at);

create table if not exists public.enquiry_status_events (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.enquiry_threads (id) on delete cascade,
  from_status text, to_status text not null, actor text, at timestamptz not null default now()
);

alter table public.couple_profiles enable row level security;
alter table public.enquiry_threads enable row level security;
alter table public.enquiry_messages enable row level security;
alter table public.enquiry_status_events enable row level security;

revoke all on public.couple_profiles, public.enquiry_threads, public.enquiry_messages, public.enquiry_status_events
  from anon, authenticated;

grant select, insert, update on public.couple_profiles to authenticated;
drop policy if exists "Couple reads own profile" on public.couple_profiles;
create policy "Couple reads own profile" on public.couple_profiles for select to authenticated using (user_id = auth.uid());
drop policy if exists "Couple inserts own profile" on public.couple_profiles;
create policy "Couple inserts own profile" on public.couple_profiles for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Couple updates own profile" on public.couple_profiles;
create policy "Couple updates own profile" on public.couple_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.enquiry_threads to authenticated;   -- sends/status changes via server route
drop policy if exists "Couple reads own threads" on public.enquiry_threads;
create policy "Couple reads own threads" on public.enquiry_threads for select to authenticated
  using (couple_id in (select id from public.couple_profiles where user_id = auth.uid()));
drop policy if exists "Claimed vendor reads addressed threads" on public.enquiry_threads;
create policy "Claimed vendor reads addressed threads" on public.enquiry_threads for select to authenticated
  using (vendor_id in (select vendor_id from public.vendor_members where user_id = auth.uid()));

grant select on public.enquiry_messages to authenticated;
drop policy if exists "Couple reads own messages" on public.enquiry_messages;
create policy "Couple reads own messages" on public.enquiry_messages for select to authenticated
  using (thread_id in (select t.id from public.enquiry_threads t join public.couple_profiles c on c.id = t.couple_id where c.user_id = auth.uid()));
drop policy if exists "Vendor reads addressed messages" on public.enquiry_messages;
create policy "Vendor reads addressed messages" on public.enquiry_messages for select to authenticated
  using (flagged = false and thread_id in (select t.id from public.enquiry_threads t join public.vendor_members m on m.vendor_id = t.vendor_id where m.user_id = auth.uid()));

drop trigger if exists couple_profiles_set_updated_at on public.couple_profiles;
create trigger couple_profiles_set_updated_at before update on public.couple_profiles
  for each row execute function public.set_updated_at();

commit;
