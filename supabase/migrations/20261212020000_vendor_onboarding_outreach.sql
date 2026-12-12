-- 20261212020000_vendor_onboarding_outreach.sql
-- Supplier onboarding (members, channels, claim tokens, submissions, media), discovery staging,
-- and the outreach engine. Reconciled:
--   * vendor_invites (VOW-14)   -> vendor_claim_tokens (VOW-20), hash-only tokens
--   * vendor_outreach (VOW-14)  -> vendor_outreach_log (+ status/approval columns) + vendor_outreach_state
--   * vendor_members / vendor_submissions: single definitions merging both drafts
-- Nothing is ever sent from the database. A log row cannot be marked sent without approved_at.
-- Idempotent.

begin;

create extension if not exists pg_trgm with schema extensions;

create or replace function public.jwt_role() returns text
language sql stable set search_path = '' as $$ select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') $$;

-- ---------- vendor members (auth user <-> vendor) ----------
create table if not exists public.vendor_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','editor')),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, vendor_id)
);
create index if not exists vendor_members_vendor_idx on public.vendor_members (vendor_id);

-- ---------- vendor channels ----------
create table if not exists public.vendor_channels (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  channel text not null check (channel in ('email','whatsapp','zalo','instagram','facebook','phone','web_form')),
  handle text not null,
  status text not null default 'unverified'
    check (status in ('unverified','verified','bounced','invalid','opted_out','replied')),
  published_by_vendor boolean default true,
  source text,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (vendor_id, channel, handle)
);

-- ---------- claim tokens (sha256 hash only; raw token lives only in the outbound message) ----------
create table if not exists public.vendor_claim_tokens (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  token_hash text not null unique,
  purpose text not null default 'claim' check (purpose in ('claim','update')),
  channel_sent text check (channel_sent in ('email','whatsapp','zalo','instagram_dm','facebook_dm','phone','manual')),
  batch_label text,
  expires_at timestamptz not null default (now() + interval '30 days'),
  first_opened_at timestamptz,
  consumed_at timestamptz,
  consumed_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists vendor_claim_tokens_vendor_idx on public.vendor_claim_tokens (vendor_id);

-- ---------- moderation queue (every channel writes here; admin approves into vendors) ----------
create table if not exists public.vendor_submissions (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid references public.vendors (id) on delete set null,
  submitted_by uuid references auth.users (id) on delete set null,
  token_id uuid references public.vendor_claim_tokens (id) on delete set null,
  source text not null check (source in
    ('web_form','magic_link_form','whatsapp','zalo','email','instagram_dm','facebook_dm','phone_assisted','spreadsheet','admin_entry')),
  category_key text references public.vendor_categories (key),
  schema_version int not null default 1,
  contact jsonb not null default '{}'::jsonb,
  attributes jsonb not null default '{}'::jsonb,
  media jsonb not null default '[]'::jsonb,
  diff jsonb,
  status text not null default 'pending' check (status in
    ('draft','pending','in_review','needs_info','changes_requested','approved','rejected')),
  reviewer_notes text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vendor_submissions_status_idx on public.vendor_submissions (status, created_at desc);
create index if not exists vendor_submissions_vendor_idx on public.vendor_submissions (vendor_id);

create or replace function public.vendor_submissions_before_write()
returns trigger
language plpgsql
set search_path = public
as $fn$
declare msg text;
begin
  new.updated_at := now();
  msg := public.validate_vendor_attributes(new.category_key, new.attributes);
  if msg is not null then
    raise exception 'invalid submission attributes: %', msg using errcode = '22023';
  end if;
  return new;
end
$fn$;
drop trigger if exists vendor_submissions_before_write on public.vendor_submissions;
create trigger vendor_submissions_before_write
  before insert or update on public.vendor_submissions
  for each row execute function public.vendor_submissions_before_write();


-- Approve a submission: merge typed attributes into the vendor (service role / admin only).
create or replace function public.approve_vendor_submission(p_submission_id uuid, p_reviewer uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  s public.vendor_submissions%rowtype;
  v_id uuid;
  cat_label text;
begin
  select * into s from public.vendor_submissions where id = p_submission_id for update;
  if not found then raise exception 'submission % not found', p_submission_id; end if;
  if s.status = 'approved' then return s.vendor_id; end if;
  if s.category_key is null then raise exception 'submission has no category_key'; end if;

  v_id := s.vendor_id;
  if v_id is null then
    select label into cat_label from public.vendor_categories where key = s.category_key;
    insert into public.vendors (name, category, category_key, email, phone, whatsapp, website, instagram, facebook,
                                attributes, profile_source, verified)
    values (coalesce(s.contact->>'name', 'Unnamed vendor'), coalesce(cat_label, s.category_key), s.category_key,
            s.contact->>'email', s.contact->>'phone', s.contact->>'whatsapp', s.contact->>'website',
            s.contact->>'instagram', s.contact->>'facebook', s.attributes, 'supplier_submitted', false)
    returning id into v_id;
  else
    update public.vendors
       set category_key = coalesce(category_key, s.category_key),
           attributes = attributes || s.attributes,           -- supplier answers win key by key
           email = coalesce(s.contact->>'email', email),
           phone = coalesce(s.contact->>'phone', phone),
           whatsapp = coalesce(s.contact->>'whatsapp', whatsapp),
           website = coalesce(s.contact->>'website', website),
           instagram = coalesce(s.contact->>'instagram', instagram),
           facebook = coalesce(s.contact->>'facebook', facebook),
           profile_source = 'supplier_submitted'
     where id = v_id;
  end if;

  update public.vendor_submissions
     set status = 'approved', vendor_id = v_id, reviewed_by = p_reviewer, reviewed_at = now()
   where id = p_submission_id;
  return v_id;
end
$fn$;
revoke all on function public.approve_vendor_submission(uuid, uuid) from public, anon, authenticated;

-- ---------- media + photo rights ----------
create table if not exists public.vendor_media (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  submission_id uuid references public.vendor_submissions (id) on delete set null,
  storage_path text not null,
  kind text not null default 'gallery' check (kind in ('hero','gallery')),
  caption text,
  sort_order int default 0,
  licence_version text not null,
  licence_accepted_at timestamptz not null,
  licence_ip inet,
  licence_user_agent text,
  social_licence boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

-- ---------- discovery staging + private provenance ----------
create table if not exists public.vendor_candidates (
  id uuid primary key default gen_random_uuid(),
  source_type text not null,
  source_url text,
  raw jsonb,
  name text, name_norm text,
  phone_e164 text, email text, domain text, ig_handle text, fb_slug text, place_id text,
  city text, category_guess text, category_key text,
  english_score smallint,
  ai_confidence numeric,
  dedupe_cluster uuid,
  matched_vendor_id uuid references public.vendors (id) on delete set null,
  status text not null default 'new' check (status in ('new','merged','rejected','promoted')),
  human_checked boolean not null default false,
  batch_id text,
  created_at timestamptz not null default now()
);
create index if not exists vendor_candidates_name_trgm on public.vendor_candidates using gin (name_norm extensions.gin_trgm_ops);

create table if not exists public.vendor_sources (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  url text, note text, created_at timestamptz not null default now()
);

-- ---------- outreach engine ----------
create table if not exists public.outreach_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null, channel text not null, language text not null check (language in ('en','vi')),
  version int not null default 1,
  subject text, body text not null, wa_template_name text,
  status text not null default 'draft' check (status in ('draft','approved','meta_approved','retired')),
  approved_by text, approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (key, channel, language, version)
);

create table if not exists public.outreach_batches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  template_id uuid references public.outreach_templates (id),
  status text not null default 'draft'
    check (status in ('draft','pending_approval','approved','sending','done','cancelled')),
  approved_by text, approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.vendor_outreach_state (
  vendor_id uuid primary key references public.vendors (id) on delete cascade,
  state text not null default 'eligible'
    check (state in ('eligible','queued','touch_1','touch_2','switch_channel','final_touch','dormant',
                     'replied','claimed','opted_out','bounced_all','do_not_contact')),
  current_channel text,
  step int not null default 0 check (step between 0 and 4),
  next_action_at timestamptz,
  stop_reason text,
  updated_at timestamptz not null default now()
);

create table if not exists public.vendor_outreach_log (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  batch_id uuid references public.outreach_batches (id) on delete set null,
  template_id uuid references public.outreach_templates (id) on delete set null,
  claim_token_id uuid references public.vendor_claim_tokens (id) on delete set null,
  channel text not null check (channel in ('email','whatsapp','zalo','instagram_dm','facebook_dm','phone','in_person','web_form')),
  step int not null default 1,
  direction text not null default 'out' check (direction in ('out','in')),
  status text not null default 'draft' check (status in
    ('draft','pending_approval','approved','queued','sent','delivered','opened','replied','bounced','failed','cancelled','opted_out')),
  recipient text,
  subject text,
  body text,
  consent_basis text,
  approved_by text,
  approved_at timestamptz,
  provider_message_id text,
  sent_at timestamptz, delivered_at timestamptz, opened_at timestamptz, replied_at timestamptz,
  error text, notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vendor_outreach_log_send_requires_approval
    check (direction = 'in' or (sent_at is null and status not in ('queued','sent','delivered','opened')) or approved_at is not null)
);
create index if not exists vendor_outreach_log_vendor_idx on public.vendor_outreach_log (vendor_id);
create index if not exists vendor_outreach_log_status_idx on public.vendor_outreach_log (status, batch_id);

drop trigger if exists vendor_outreach_log_set_updated_at on public.vendor_outreach_log;
create trigger vendor_outreach_log_set_updated_at before update on public.vendor_outreach_log
  for each row execute function public.set_updated_at();

create table if not exists public.suppression_list (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('email','phone','instagram','domain')),
  value_hash text not null,
  reason text, created_at timestamptz not null default now(),
  unique (kind, value_hash)
);

-- ---------- RLS ----------
alter table public.vendor_members enable row level security;
alter table public.vendor_channels enable row level security;
alter table public.vendor_claim_tokens enable row level security;
alter table public.vendor_submissions enable row level security;
alter table public.vendor_media enable row level security;
alter table public.vendor_candidates enable row level security;
alter table public.vendor_sources enable row level security;
alter table public.outreach_templates enable row level security;
alter table public.outreach_batches enable row level security;
alter table public.vendor_outreach_state enable row level security;
alter table public.vendor_outreach_log enable row level security;
alter table public.suppression_list enable row level security;

revoke all on public.vendor_members, public.vendor_channels, public.vendor_claim_tokens, public.vendor_submissions,
  public.vendor_media, public.vendor_candidates, public.vendor_sources, public.outreach_templates,
  public.outreach_batches, public.vendor_outreach_state, public.vendor_outreach_log, public.suppression_list
  from anon, authenticated;
-- tokens, candidates, sources, templates, batches, outreach_*, suppression, channels: service role only (no policies).

grant select on public.vendor_members to authenticated;
drop policy if exists "Members read own memberships" on public.vendor_members;
create policy "Members read own memberships" on public.vendor_members for select to authenticated using (user_id = auth.uid());

grant select on public.vendor_media to authenticated;
drop policy if exists "Vendors read own media" on public.vendor_media;
create policy "Vendors read own media" on public.vendor_media for select to authenticated
  using (vendor_id in (select vendor_id from public.vendor_members where user_id = auth.uid()));

grant select, insert, update on public.vendor_submissions to authenticated;
drop policy if exists "Members read own submissions" on public.vendor_submissions;
create policy "Members read own submissions" on public.vendor_submissions for select to authenticated
  using (submitted_by = auth.uid() or vendor_id in (select vendor_id from public.vendor_members where user_id = auth.uid()));
drop policy if exists "Members insert own submissions" on public.vendor_submissions;
create policy "Members insert own submissions" on public.vendor_submissions for insert to authenticated
  with check (submitted_by = auth.uid() and status in ('draft','pending')
              and (vendor_id is null or vendor_id in (select vendor_id from public.vendor_members where user_id = auth.uid())));
drop policy if exists "Members update own draft submissions" on public.vendor_submissions;
create policy "Members update own draft submissions" on public.vendor_submissions for update to authenticated
  using (submitted_by = auth.uid() and status in ('draft','needs_info','changes_requested'))
  with check (submitted_by = auth.uid() and status in ('draft','pending'));

commit;
