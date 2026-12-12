-- 20261212040000_whatsapp_assistant.sql
-- WhatsApp assistant ("Linh") storage, verbatim from PR #8 (supabase/002_whatsapp.sql, branch cursor/whatsapp-assistant-f16a).
-- Idempotent. Service role only.

begin;
--
-- RLS is enabled and there are no policies. The webhook uses the service role,
-- which bypasses RLS. anon and authenticated are revoked and cannot read or write.

create table if not exists public.whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  phone_hash text not null,
  phone text not null,
  profile_name text,
  name text,
  email text,
  wedding_date text,
  destination text,
  guest_count text,
  budget text,
  status text not null default 'new',
  handoff boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_contacts_phone_hash_key unique (phone_hash)
);

comment on table public.whatsapp_contacts is
  'WhatsApp leads. Service role only. phone is the raw number; phone_hash is SHA-256 hex of that E.164 string including the leading plus.';

comment on column public.whatsapp_contacts.phone is
  'Raw E.164 number, including the leading plus.';

comment on column public.whatsapp_contacts.phone_hash is
  'Lowercase hex SHA-256 of the raw E.164 phone, including the leading plus.';

comment on column public.whatsapp_contacts.status is
  'new, chatting, limited, or handed_off.';

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.whatsapp_contacts (id) on delete cascade,
  direction text not null,
  body text not null,
  twilio_sid text,
  created_at timestamptz not null default now(),
  constraint whatsapp_messages_direction_check check (direction in ('in', 'out')),
  constraint whatsapp_messages_twilio_sid_key unique (twilio_sid)
);

comment on table public.whatsapp_messages is
  'Inbound and outbound WhatsApp messages. Service role only. Deleting a contact deletes its messages.';

create index if not exists whatsapp_messages_contact_created_idx
  on public.whatsapp_messages (contact_id, created_at desc);

create or replace function public.whatsapp_contacts_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists whatsapp_contacts_set_updated_at on public.whatsapp_contacts;

create trigger whatsapp_contacts_set_updated_at
  before update on public.whatsapp_contacts
  for each row
  execute function public.whatsapp_contacts_set_updated_at();

revoke all on function public.whatsapp_contacts_set_updated_at() from public, anon, authenticated;
grant execute on function public.whatsapp_contacts_set_updated_at() to service_role;

alter table public.whatsapp_contacts enable row level security;
alter table public.whatsapp_messages enable row level security;

revoke all on table public.whatsapp_contacts from public, anon, authenticated;
revoke all on table public.whatsapp_messages from public, anon, authenticated;

grant select, insert, update, delete on table public.whatsapp_contacts to service_role;
grant select, insert, update, delete on table public.whatsapp_messages to service_role;

commit;
