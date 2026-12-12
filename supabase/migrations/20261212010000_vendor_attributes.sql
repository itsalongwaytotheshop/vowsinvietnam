-- 20261212010000_vendor_attributes.sql
-- Vows in Vietnam: vendor categories, typed attribute definitions, FX, additive vendor columns,
-- attribute validation trigger, public read model (vendors_public) and search_vendors() RPC.
-- Reconciled from supabase/002_vendor_attributes.sql (VOW-14) + vendors/onboarding-plan/draft_002_vendor_onboarding.sql (VOW-20).
-- Onboarding/outreach tables live in 20261212020000; couple inbox in 20261212030000; WhatsApp in 20261212040000.
-- Idempotent: safe to re-run. Does NOT touch the 29-column member SELECT grant on public.vendors
-- (new columns are never granted to authenticated; members read the vendors_public view instead).

begin;


-- ---------------------------------------------------------------- categories
create table if not exists public.vendor_categories (
  key text primary key,
  label text not null,
  label_vi text,
  description text,
  db_category_names text[] not null default '{}',
  sort_order int not null default 0,
  active boolean not null default true
);

-- ---------------------------------------------------------------- attribute definitions
create table if not exists public.vendor_attribute_defs (
  scope text not null,                      -- 'common' or vendor_categories.key
  field_key text not null,
  label text not null,
  label_vi text,
  field_type text not null check (field_type in
    ('boolean','single_select','multi_select','range','currency','number','text','url','email','phone')),
  exposure text not null check (exposure in ('public_filter','public_display','intake_only')),
  options jsonb,                            -- [{value,label}]
  unit text,
  min_value numeric,
  max_value numeric,
  tier smallint not null default 2 check (tier between 1 and 3),
  filter_priority smallint,
  vietnam_specific boolean not null default false,
  intake_question text,
  help_text text,
  evidence text[],
  sort_order int not null default 0,
  active boolean not null default true,
  primary key (scope, field_key)
);
create index if not exists vendor_attribute_defs_field_key_idx on public.vendor_attribute_defs (field_key);

-- ---------------------------------------------------------------- FX (placeholder rates for sorting only)
create table if not exists public.fx_rates (
  currency text primary key check (currency in ('VND','USD','AUD')),
  vnd_per_unit numeric not null check (vnd_per_unit > 0),
  updated_at timestamptz not null default now()
);
-- Rates from open.er-api.com, last updated Sat 12 Dec 2026 00:02 UTC (11:02 AEDT). Used only to sort/filter by normalised price.
insert into public.fx_rates (currency, vnd_per_unit, updated_at) values ('VND',1,now()),('USD',26086,now()),('AUD',17030,now())
  on conflict (currency) do update set vnd_per_unit = excluded.vnd_per_unit, updated_at = excluded.updated_at;

-- ---------------------------------------------------------------- vendors: new columns
alter table public.vendors
  add column if not exists category_key text references public.vendor_categories (key),
  add column if not exists attributes jsonb not null default '{}'::jsonb,
  add column if not exists attributes_updated_at timestamptz,
  add column if not exists profile_source text not null default 'research'
    check (profile_source in ('research','supplier_submitted','admin_entered')),
  add column if not exists price_from_vnd numeric;  -- filled by trigger from price_from + fx_rates

-- Filterable columns derived from attributes (stored generated: cannot drift out of sync).
alter table public.vendors
  add column if not exists english_fluency text
    generated always as (attributes->>'english_fluency') stored,
  add column if not exists western_wedding_experience boolean
    generated always as ((attributes->>'western_wedding_experience')::boolean) stored,
  add column if not exists serves_australian_couples boolean
    generated always as ((attributes->>'serves_australian_couples')::boolean) stored,
  add column if not exists english_materials boolean
    generated always as ((attributes->>'english_materials')::boolean) stored,
  add column if not exists base_city_key text
    generated always as (attributes->>'base_city') stored,
  add column if not exists price_currency text
    generated always as (attributes->'price_from'->>'currency') stored,
  add column if not exists price_from_amount numeric
    generated always as ((attributes->'price_from'->>'amount')::numeric) stored,
  add column if not exists deposit_percent_max numeric
    generated always as ((attributes->'deposit_percent'->>'max')::numeric) stored,
  add column if not exists response_time text
    generated always as (attributes->>'response_time') stored,
  add column if not exists years_in_business numeric
    generated always as ((attributes->>'years_in_business')::numeric) stored,
  add column if not exists lgbtq_friendly boolean
    generated always as ((attributes->>'lgbtq_friendly')::boolean) stored,
  add column if not exists has_zalo boolean
    generated always as (coalesce(nullif(attributes->>'zalo_id','') is not null, false)) stored,
  add column if not exists capacity_min integer
    generated always as ((attributes->'capacity_seated'->>'min')::integer) stored,
  add column if not exists capacity_max integer
    generated always as ((attributes->'capacity_seated'->>'max')::integer) stored;

-- Existing indexes from 001 (category, city) stay. New ones:
create index if not exists vendors_category_key_idx on public.vendors (category_key);
create index if not exists vendors_attributes_gin on public.vendors using gin (attributes jsonb_path_ops);
create index if not exists vendors_service_regions_gin on public.vendors using gin ((attributes->'service_regions'));
create index if not exists vendors_languages_spoken_gin on public.vendors using gin ((attributes->'languages_spoken'));
create index if not exists vendors_contact_channels_gin on public.vendors using gin ((attributes->'contact_channels'));
create index if not exists vendors_english_fluency_idx on public.vendors (category_key, english_fluency) where english_fluency is not null;
create index if not exists vendors_western_exp_idx on public.vendors (category_key) where western_wedding_experience is true;
create index if not exists vendors_aus_couples_idx on public.vendors (category_key) where serves_australian_couples is true;
create index if not exists vendors_base_city_key_idx on public.vendors (category_key, base_city_key);
create index if not exists vendors_price_from_vnd_idx on public.vendors (category_key, price_from_vnd) where price_from_vnd is not null;
create index if not exists vendors_has_zalo_idx on public.vendors (category_key) where has_zalo;
create index if not exists vendors_capacity_idx on public.vendors (capacity_max) where category_key = 'venues';

-- ---------------------------------------------------------------- validation
create or replace function public.validate_vendor_attributes(p_category text, p_attrs jsonb)
returns text
language plpgsql
stable
set search_path = public
as $fn$
declare
  k text;
  v jsonb;
  d public.vendor_attribute_defs%rowtype;
  el jsonb;
  allowed text[];
  n numeric;
begin
  if p_attrs is null then
    return null;
  end if;
  if jsonb_typeof(p_attrs) <> 'object' then
    return 'attributes must be a JSON object';
  end if;

  for k, v in select key, value from jsonb_each(p_attrs) loop
    select * into d
      from public.vendor_attribute_defs
     where field_key = k and active and scope in ('common', coalesce(p_category, 'common'))
     order by (scope = 'common')   -- category-specific definition wins
     limit 1;
    if not found then
      return format('unknown attribute "%s" for category "%s"', k, coalesce(p_category, '(none)'));
    end if;
    if jsonb_typeof(v) = 'null' then
      continue;
    end if;

    if d.options is not null then
      select array_agg(o->>'value') into allowed from jsonb_array_elements(d.options) o;
    else
      allowed := null;
    end if;

    if d.field_type = 'boolean' then
      if jsonb_typeof(v) <> 'boolean' then return format('"%s" must be true/false', k); end if;
    elsif d.field_type = 'number' then
      if jsonb_typeof(v) <> 'number' then return format('"%s" must be a number', k); end if;
      n := (v #>> '{}')::numeric;
      if (d.min_value is not null and n < d.min_value) or (d.max_value is not null and n > d.max_value) then
        return format('"%s" out of range', k);
      end if;
    elsif d.field_type in ('text','url','email','phone') then
      if jsonb_typeof(v) <> 'string' then return format('"%s" must be text', k); end if;
    elsif d.field_type = 'single_select' then
      if jsonb_typeof(v) <> 'string' then return format('"%s" must be one option value', k); end if;
      if allowed is not null and not ((v #>> '{}') = any (allowed)) then
        return format('"%s": "%s" is not a valid option', k, v #>> '{}');
      end if;
    elsif d.field_type = 'multi_select' then
      if jsonb_typeof(v) <> 'array' then return format('"%s" must be an array', k); end if;
      for el in select * from jsonb_array_elements(v) loop
        if jsonb_typeof(el) <> 'string' then return format('"%s" must contain text values', k); end if;
        if allowed is not null and not ((el #>> '{}') = any (allowed)) then
          return format('"%s": "%s" is not a valid option', k, el #>> '{}');
        end if;
      end loop;
    elsif d.field_type = 'range' then
      if jsonb_typeof(v) <> 'object' then return format('"%s" must be {min,max}', k); end if;
      if (v ? 'min' and jsonb_typeof(v->'min') <> 'number') or (v ? 'max' and jsonb_typeof(v->'max') <> 'number') then
        return format('"%s" min/max must be numbers', k);
      end if;
      if v ? 'min' and v ? 'max' and (v->>'min')::numeric > (v->>'max')::numeric then
        return format('"%s" min is greater than max', k);
      end if;
      if (d.min_value is not null and v ? 'min' and (v->>'min')::numeric < d.min_value)
         or (d.max_value is not null and v ? 'max' and (v->>'max')::numeric > d.max_value) then
        return format('"%s" out of allowed range', k);
      end if;
    elsif d.field_type = 'currency' then
      if jsonb_typeof(v) <> 'object' or jsonb_typeof(v->'amount') is distinct from 'number'
         or jsonb_typeof(v->'currency') is distinct from 'string' then
        return format('"%s" must be {amount, currency}', k);
      end if;
      if (v->>'amount')::numeric < 0 or (v->>'currency') not in ('VND','USD','AUD') then
        return format('"%s" needs amount >= 0 and currency VND, USD or AUD', k);
      end if;
    end if;
  end loop;
  return null;
end
$fn$;

create or replace function public.vendors_before_write()
returns trigger
language plpgsql
set search_path = public
as $fn$
declare
  msg text;
  rate numeric;
  run_check boolean;
begin
  new.attributes := coalesce(new.attributes, '{}'::jsonb);
  run_check := (tg_op = 'INSERT');
  if tg_op = 'UPDATE' then
    run_check := new.attributes is distinct from old.attributes or new.category_key is distinct from old.category_key;
  end if;
  if run_check then
    msg := public.validate_vendor_attributes(new.category_key, new.attributes);
    if msg is not null then
      raise exception 'invalid vendor attributes: %', msg using errcode = '22023';
    end if;
    new.attributes_updated_at := now();
    -- normalised starting price in VND for sorting/filtering across currencies
    new.price_from_vnd := null;
    if new.attributes->'price_from' is not null and jsonb_typeof(new.attributes->'price_from') = 'object' then
      select vnd_per_unit into rate from public.fx_rates where currency = new.attributes->'price_from'->>'currency';
      if rate is not null then
        new.price_from_vnd := round((new.attributes->'price_from'->>'amount')::numeric * rate);
      end if;
    end if;
  end if;
  return new;
end
$fn$;

drop trigger if exists vendors_attributes_before_write on public.vendors;
create trigger vendors_attributes_before_write
  before insert or update on public.vendors
  for each row execute function public.vendors_before_write();


-- ---------------------------------------------------------------- vendors: onboarding/listing columns (from VOW-20 draft)
-- english_level = researched/admin label; english_fluency (generated, above) = supplier-declared via attributes.
alter table public.vendors
  add column if not exists schema_version int,
  add column if not exists cities_served text[],
  add column if not exists willing_to_travel boolean,
  add column if not exists english_level text,
  add column if not exists english_score smallint,
  add column if not exists starting_price_vnd bigint,
  add column if not exists starting_price_aud int,
  add column if not exists preferred_channels text[],
  add column if not exists zalo text,
  add column if not exists place_id text,
  add column if not exists parent_group uuid,
  add column if not exists claim_status text not null default 'unclaimed',
  add column if not exists listing_status text not null default 'live',   -- backfills existing researched rows as live
  add column if not exists founding_member boolean not null default false,
  add column if not exists profile_completeness smallint default 0;
alter table public.vendors alter column listing_status set default 'draft';  -- new rows start as draft

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'vendors_english_score_chk') then
    alter table public.vendors add constraint vendors_english_score_chk check (english_score between 0 and 5);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendors_claim_status_chk') then
    alter table public.vendors add constraint vendors_claim_status_chk check (claim_status in ('unclaimed','invited','claimed','verified'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendors_listing_status_chk') then
    alter table public.vendors add constraint vendors_listing_status_chk check (listing_status in ('draft','live','hidden'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendors_preferred_channels_chk') then
    alter table public.vendors add constraint vendors_preferred_channels_chk
      check (preferred_channels <@ array['email','whatsapp','zalo','instagram','facebook','phone','web_form']::text[]);
  end if;
end $$;

create index if not exists vendors_cities_served_idx on public.vendors using gin (cities_served);
create index if not exists vendors_listing_claim_idx on public.vendors (listing_status, claim_status);
create unique index if not exists vendors_place_id_uidx on public.vendors (place_id) where place_id is not null;

-- ---------------------------------------------------------------- public read model
-- Migration 20261212000000_vendors_lock_source_columns.sql revokes table-wide SELECT on vendors from members and
-- grants only 29 public columns. attributes also holds intake-only fields (WhatsApp/Zalo numbers, tax code,
-- payment terms...), so members must NOT read vendors.attributes directly. They read this view instead, which
-- exposes only non-intake-only keys as public_attributes. Runs with owner rights (security_invoker = false).
create or replace view public.vendors_public with (security_invoker = false) as
select v.id, v.name, v.slug, v.category, v.subcategory, v.city, v.region, v.province, v.country, v.description,
       v.services, v.languages, v.english_speaking, v.price_tier, v.price_notes, v.website, v.email, v.phone,
       v.whatsapp, v.instagram, v.facebook, v.address, v.lat, v.lng, v.verified, v.last_checked, v.tags,
       v.created_at, v.updated_at,
       v.category_key,
       (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
          from jsonb_each(v.attributes) e
          join public.vendor_attribute_defs d
            on d.field_key = e.key and d.active and d.scope in ('common', v.category_key)
         where d.exposure <> 'intake_only') as public_attributes,
       v.english_fluency, v.western_wedding_experience, v.serves_australian_couples, v.english_materials,
       v.base_city_key, v.price_currency, v.price_from_amount, v.price_from_vnd, v.deposit_percent_max,
       v.response_time, v.years_in_business, v.lgbtq_friendly, v.has_zalo, v.capacity_min, v.capacity_max,
       v.listing_status, v.claim_status, v.cities_served, v.english_level, v.starting_price_aud, v.starting_price_vnd,
       v.preferred_channels, v.founding_member, v.profile_completeness
  from public.vendors v;
revoke all on public.vendors_public from anon;
grant select on public.vendors_public to authenticated;

-- Filter RPC for the members directory. SECURITY DEFINER so it can use the GIN index on vendors.attributes, but it
-- only accepts keys that are public_filter fields, and returns the public read model only.
-- p_contains example: {"service_regions":["da-nang"],"western_wedding_experience":true,"photo_services":["drone"]}
create or replace function public.search_vendors(
  p_category text default null,
  p_contains jsonb default '{}'::jsonb,
  p_min_english text default null,            -- basic | conversational | fluent | native
  p_max_price_vnd numeric default null,
  p_limit int default 50,
  p_offset int default 0)
returns setof public.vendors_public
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  bad text;
  levels text[];
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  p_contains := coalesce(p_contains, '{}'::jsonb);
  select k into bad
    from jsonb_object_keys(p_contains) k
   where not exists (
     select 1 from public.vendor_attribute_defs d
      where d.field_key = k and d.active and d.exposure = 'public_filter'
        and (p_category is null or d.scope in ('common', p_category)))
   limit 1;
  if bad is not null then
    raise exception 'not a filterable field: %', bad using errcode = '22023';
  end if;
  levels := case p_min_english
    when 'basic' then array['basic','conversational','fluent','native']
    when 'conversational' then array['conversational','fluent','native']
    when 'fluent' then array['fluent','native']
    when 'native' then array['native']
    else null end;
  return query
    select pv.*
      from public.vendors v
      join public.vendors_public pv on pv.id = v.id
     where (p_category is null or v.category_key = p_category)
       and v.attributes @> p_contains
       and (levels is null or v.english_fluency = any (levels))
       and (p_max_price_vnd is null or v.price_from_vnd <= p_max_price_vnd)
     order by v.verified desc, v.price_from_vnd nulls last, v.name
     limit least(coalesce(p_limit, 50), 200) offset greatest(coalesce(p_offset, 0), 0);
end
$fn$;
revoke all on function public.search_vendors(text, jsonb, text, numeric, int, int) from public, anon;
grant execute on function public.search_vendors(text, jsonb, text, numeric, int, int) to authenticated;

-- ---------------------------------------------------------------- RLS (reference tables)
alter table public.vendor_categories enable row level security;
alter table public.vendor_attribute_defs enable row level security;
alter table public.fx_rates enable row level security;
revoke all on public.vendor_categories, public.vendor_attribute_defs, public.fx_rates from anon;
revoke all on public.fx_rates from authenticated;   -- service role only
revoke all on public.vendor_categories, public.vendor_attribute_defs from authenticated;
grant select on public.vendor_categories, public.vendor_attribute_defs to authenticated;

drop policy if exists "Authenticated read categories" on public.vendor_categories;
create policy "Authenticated read categories" on public.vendor_categories for select to authenticated using (active);
drop policy if exists "Authenticated read attribute defs" on public.vendor_attribute_defs;
create policy "Authenticated read attribute defs" on public.vendor_attribute_defs for select to authenticated using (active);


-- ---------------------------------------------------------------- seed: categories

insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('venues','Venues','Địa điểm cưới','Resorts, hotels, villas, beach clubs, restaurants and standalone venues that host weddings.',array['Venue (non-hotel)','Hotel / resort (not yet in vendors table)']::text[],1)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('planners','Wedding planners','Wedding planner / điều phối','Full planners, destination planners, coordinators and elopement planners.',array['Wedding planner']::text[],2)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('photographers','Photographers','Nhiếp ảnh gia','Wedding, pre-wedding and elopement photographers.',array['Photographer']::text[],3)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('videographers','Videographers','Quay phim cưới','Wedding film and highlight videographers.',array['Videographer']::text[],4)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('florists','Florists','Hoa cưới','Bridal flowers, ceremony and reception floral design.',array['Florist & decorator (florist portion)']::text[],5)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('hair_makeup','Hair & makeup','Trang điểm & làm tóc','Bridal hair and makeup artists.',array['Hair & makeup']::text[],6)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('celebrants_mcs','Celebrants, officiants & MCs','Chủ lễ / MC','Symbolic ceremony celebrants, officiants and wedding MCs. Legal registration is a separate service (see legal_registration).',array['Celebrant','MC / host']::text[],7)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('catering','Catering & bars','Ăn uống & quầy bar','Caterers, banquet kitchens and bar services.',array['Caterer']::text[],8)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('music','Music, DJs & bands','Âm nhạc / DJ / ban nhạc','DJs, live bands, ceremony musicians and traditional performers.',array['Music & entertainment']::text[],9)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('dresses_tailors','Dresses & tailors','Váy cưới & may đo','Bridal and groom wear, ao dai, tailoring and rental.',array['Bridal wear & tailoring']::text[],10)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('cakes','Cakes & desserts','Bánh cưới','Wedding cakes and dessert tables.',array['Cake maker']::text[],11)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('transport','Wedding transport','Xe cưới & đưa đón','Wedding cars, guest shuttles, airport transfers and boats.',array['Transport']::text[],12)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('decor_lighting','Decor, lighting & sound hire','Trang trí, ánh sáng & âm thanh','Styling, backdrops, furniture hire, lighting, PA and AV hire.',array['Florist & decorator (decor portion)','Lighting, sound & equipment hire']::text[],13)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('stationery_favours','Stationery & favours','Thiệp cưới & quà tặng','Invitations, signage, welcome gifts and favours.',array['Stationery & invitations']::text[],14)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('entertainment_extras','Photo booth, fireworks & entertainment','Photo booth & giải trí','Photo booths, fireworks, sky lanterns, performers, kids entertainers.',array['Photo booth','Fireworks, lanterns & entertainment']::text[],15)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;
insert into public.vendor_categories (key,label,label_vi,description,db_category_names,sort_order) values ('legal_registration','Legal & registration services','Dịch vụ pháp lý & đăng ký kết hôn','Document translation, notarisation and marriage-registration assistance for foreign couples. Vendor-stated services only; not legal advice.',array['Legal & marriage registration services']::text[],16)
  on conflict (key) do update set label=excluded.label,label_vi=excluded.label_vi,description=excluded.description,db_category_names=excluded.db_category_names,sort_order=excluded.sort_order;

-- ---------------------------------------------------------------- seed: attribute definitions
insert into public.vendor_attribute_defs (scope,field_key,label,label_vi,field_type,exposure,options,unit,min_value,max_value,tier,filter_priority,vietnam_specific,intake_question,help_text,evidence,sort_order) values
('common','base_city','Based in','Thành phố hoạt động chính','single_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,1,1,false,'Which city is your business based in?',null,array['weddingwire-us','theknot','easyweddings','weddingbazaar','wedmegood','bridestory','blissfulbrides']::text[],1),
('common','service_regions','Regions you work in','Khu vực phục vụ','multi_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,1,2,true,'Which of these places will you work in for a wedding? Tick every place you are happy to travel to.',null,array['bridestory','weddingwire-us (Destination / Travel service)','weddingsabroad']::text[],2),
('common','travel_fee_policy','Travel fee outside your base city',null,'single_select','public_display','[{"value": "included_in_price", "label": "Included in price"}, {"value": "extra_fee_quoted_per_trip", "label": "Extra fee quoted per trip"}, {"value": "flat_fee_per_region", "label": "Flat fee per region"}, {"value": "i_do_not_travel", "label": "I do not travel"}]'::jsonb,null,null,null,2,null,true,'If a couple books you outside your home city, how do you charge for travel?',null,null,3),
('common','english_fluency','English fluency (main contact)','Mức độ tiếng Anh','single_select','public_filter','[{"value": "none", "label": "No English"}, {"value": "basic", "label": "Basic (simple messages)"}, {"value": "conversational", "label": "Conversational"}, {"value": "fluent", "label": "Fluent (can run a briefing call)"}, {"value": "native", "label": "Native / bilingual"}]'::jsonb,null,null,null,1,3,true,'How comfortable is the person couples will talk to with English? (Couples see this as a badge.)',null,array['gap: no audited site filters on this']::text[],4),
('common','languages_spoken','Languages spoken by your team','Ngôn ngữ','multi_select','public_filter','[{"value": "english", "label": "English"}, {"value": "vietnamese", "label": "Vietnamese"}, {"value": "mandarin_chinese", "label": "Mandarin Chinese"}, {"value": "cantonese", "label": "Cantonese"}, {"value": "korean", "label": "Korean"}, {"value": "japanese", "label": "Japanese"}, {"value": "french", "label": "French"}, {"value": "german", "label": "German"}, {"value": "russian", "label": "Russian"}, {"value": "spanish", "label": "Spanish"}, {"value": "italian", "label": "Italian"}, {"value": "thai", "label": "Thai"}, {"value": "hindi", "label": "Hindi"}, {"value": "other", "label": "Other"}]'::jsonb,null,null,null,1,6,false,'Which languages can your team work in?',null,array['weddingwire-us (officiants: Languages + Bilingual filters)']::text[],5),
('common','english_materials','Quotes, contracts and price list available in English',null,'boolean','public_filter',null,null,null,null,2,7,true,'Can you send quotes, contracts and price lists in English?',null,array['gap']::text[],6),
('common','western_wedding_experience','Has photographed/planned/served Western (non-Vietnamese) weddings','Kinh nghiệm đám cưới phương Tây','boolean','public_filter',null,null,null,null,1,4,true,'Have you worked on weddings for couples from Australia, the UK, USA, Europe etc.?',null,array['gap: no audited site filters on this']::text[],7),
('common','western_weddings_count','Western / international weddings completed',null,'single_select','public_display','[{"value": "0", "label": "0"}, {"value": "1_5", "label": "1-5"}, {"value": "6_20", "label": "6-20"}, {"value": "21_50", "label": "21-50"}, {"value": "50", "label": "50+"}]'::jsonb,null,null,null,2,null,true,'Roughly how many weddings for international couples have you done?',null,null,8),
('common','serves_australian_couples','Has worked with Australian couples','Từng phục vụ cặp đôi Úc','boolean','public_filter',null,null,null,null,1,5,true,'Have you worked with couples from Australia before?',null,array['gap']::text[],9),
('common','client_countries','Countries of past couples',null,'multi_select','public_display','[{"value": "australia", "label": "Australia"}, {"value": "new_zealand", "label": "New Zealand"}, {"value": "united_states", "label": "United States"}, {"value": "canada", "label": "Canada"}, {"value": "united_kingdom", "label": "United Kingdom"}, {"value": "ireland", "label": "Ireland"}, {"value": "singapore", "label": "Singapore"}, {"value": "europe", "label": "Europe"}, {"value": "south_korea", "label": "South Korea"}, {"value": "japan", "label": "Japan"}, {"value": "india", "label": "India"}, {"value": "middle_east", "label": "Middle East"}, {"value": "vietnam_local_couples", "label": "Vietnam (local couples)"}, {"value": "other", "label": "Other"}]'::jsonb,null,null,null,3,null,false,'Where have your couples come from? (tick all)',null,null,10),
('common','years_in_business','Years in business',null,'number','public_filter',null,'years',null,null,2,10,false,'How many years have you been working in weddings?',null,null,11),
('common','price_currency','Currency you quote in',null,'single_select','public_display','[{"value": "VND", "label": "VND (Vietnamese dong)"}, {"value": "USD", "label": "USD"}, {"value": "AUD", "label": "AUD"}]'::jsonb,null,null,null,1,null,true,'Which currency do you normally quote in?',null,array['gap']::text[],12),
('common','price_from','Starting price (package or hourly, see category)',null,'currency','public_filter',null,null,null,null,1,8,true,'What is the lowest price couples can expect to pay? (state the currency and what it covers)','Stored as {amount, currency}; normalised to price_from_vnd by trigger for sorting.',array['weddingwire-us','hitched','weddingwire-in','weddingbazaar','wedmegood','bridestory']::text[],13),
('common','price_tier','Price level',null,'single_select','public_filter','[{"value": "budget", "label": "Budget"}, {"value": "mid_range", "label": "Mid-range"}, {"value": "premium", "label": "Premium"}, {"value": "luxury", "label": "Luxury"}]'::jsonb,null,null,null,1,9,false,'Which best describes your pricing for international couples?',null,array['bridestory ($ / $$ / $$$)','hitched','weddingwire-us (price bands)']::text[],14),
('common','prices_published','Prices can be shown publicly',null,'boolean','intake_only',null,null,null,null,2,null,false,'Are we allowed to show your starting price on your public profile?',null,null,15),
('common','deposit_percent','Deposit to confirm booking (%)',null,'range','public_display',null,'%',0,100,2,null,true,'What deposit (percent of total) locks in the date?',null,array['gap']::text[],16),
('common','deposit_currency','Deposit / payment currency',null,'single_select','public_display','[{"value": "VND", "label": "VND (Vietnamese dong)"}, {"value": "USD", "label": "USD"}, {"value": "AUD", "label": "AUD"}]'::jsonb,null,null,null,2,null,true,'Which currency do you take the deposit in?',null,array['gap']::text[],17),
('common','payment_methods','Payment methods accepted',null,'multi_select','public_display','[{"value": "bank_transfer_to_vietnamese_account_vnd", "label": "Bank transfer to Vietnamese account (VND)"}, {"value": "international_bank_transfer_usd_aud", "label": "International bank transfer (USD/AUD)"}, {"value": "wise", "label": "Wise"}, {"value": "paypal", "label": "PayPal"}, {"value": "credit_debit_card", "label": "Credit / debit card"}, {"value": "cash_vnd", "label": "Cash VND"}, {"value": "cash_usd", "label": "Cash USD"}, {"value": "momo_zalopay_vnpay", "label": "MoMo / ZaloPay / VNPay"}]'::jsonb,null,null,null,2,null,true,'How can an overseas couple pay you? (tick all)',null,array['gap']::text[],18),
('common','card_surcharge_percent','Card surcharge (%)',null,'number','intake_only',null,'%',null,null,3,null,true,'If you charge a card fee, what percentage?',null,null,19),
('common','balance_due','Balance due',null,'single_select','intake_only','[{"value": "on_booking", "label": "On booking"}, {"value": "30_days_before", "label": "30+ days before"}, {"value": "14_days_before", "label": "14 days before"}, {"value": "on_the_day", "label": "On the day"}, {"value": "after_the_wedding", "label": "After the wedding"}]'::jsonb,null,null,null,3,null,false,'When is the final balance due?',null,null,20),
('common','cancellation_policy','Cancellation / date-change policy',null,'single_select','public_display','[{"value": "flexible_full_refund_up_to_30_days", "label": "Flexible (full refund up to 30 days)"}, {"value": "moderate_partial_refund", "label": "Moderate (partial refund)"}, {"value": "strict", "label": "Strict"}, {"value": "deposit_non_refundable", "label": "Deposit non-refundable"}, {"value": "date_change_allowed_once", "label": "Date change allowed once"}]'::jsonb,null,null,null,2,null,false,'What happens if a couple cancels or changes date?',null,null,21),
('common','vat_invoice','Can issue official VAT invoice',null,'boolean','intake_only',null,null,null,null,3,null,true,'Can you issue an official VAT (e-invoice) if requested?',null,null,22),
('common','response_time','Typical enquiry reply time',null,'single_select','public_filter','[{"value": "within_2_hours", "label": "Within 2 hours"}, {"value": "same_day", "label": "Same day"}, {"value": "within_24_hours", "label": "Within 24 hours"}, {"value": "within_48_hours", "label": "Within 48 hours"}, {"value": "slower_than_48_hours", "label": "Slower than 48 hours"}]'::jsonb,null,null,null,2,11,false,'How fast do you usually reply to a new enquiry?',null,array['hitched (Replies within 24 hours)','weddingwire-us']::text[],23),
('common','whatsapp_number','WhatsApp number',null,'phone','intake_only',null,null,null,null,1,null,true,'Which WhatsApp number can couples message? (include +84)',null,array['gap']::text[],24),
('common','zalo_id','Zalo number or ID','Số Zalo','text','intake_only',null,null,null,null,1,null,true,'Do you use Zalo? Share your Zalo phone number or ID.',null,array['gap']::text[],25),
('common','contact_channels','Channels you answer on','Kênh liên hệ','multi_select','public_filter','[{"value": "whatsapp", "label": "WhatsApp"}, {"value": "zalo", "label": "Zalo"}, {"value": "email", "label": "Email"}, {"value": "instagram_dm", "label": "Instagram DM"}, {"value": "facebook_messenger", "label": "Facebook Messenger"}, {"value": "phone_call", "label": "Phone call"}, {"value": "line", "label": "LINE"}, {"value": "wechat", "label": "WeChat"}, {"value": "kakaotalk", "label": "KakaoTalk"}]'::jsonb,null,null,null,1,12,true,'Where do you answer messages fastest? (tick all)',null,array['gap']::text[],26),
('common','preferred_channel','Preferred first-contact channel',null,'single_select','intake_only','[{"value": "whatsapp", "label": "WhatsApp"}, {"value": "zalo", "label": "Zalo"}, {"value": "email", "label": "Email"}, {"value": "instagram_dm", "label": "Instagram DM"}, {"value": "facebook_messenger", "label": "Facebook Messenger"}, {"value": "phone_call", "label": "Phone call"}]'::jsonb,null,null,null,1,null,true,'Where should we (and couples) message you first?',null,null,27),
('common','contact_person','Main contact person name + role',null,'text','intake_only',null,null,null,null,1,null,false,'Who is the best person to talk to, and what is their role?',null,null,28),
('common','consult_timezone_friendly','Video calls possible in Australian/NZ hours',null,'boolean','public_filter',null,null,null,null,3,13,true,'Can you do a video call at Australian daytime/evening hours (AEST/AEDT)?',null,array['gap']::text[],29),
('common','lgbtq_friendly','LGBTQ+ couples welcome',null,'boolean','public_filter',null,null,null,null,2,14,false,'Do you welcome and have experience with same-sex couples?',null,array['weddingwire-us (Support Diversity)','theknot','hitched']::text[],30),
('common','ownership_tags','Ownership (optional)',null,'multi_select','public_display','[{"value": "women_owned", "label": "Women-owned"}, {"value": "lgbtq_owned", "label": "LGBTQ+-owned"}, {"value": "locally_owned_vietnamese", "label": "Locally-owned (Vietnamese)"}, {"value": "expat_foreign_run", "label": "Expat / foreign-run"}, {"value": "family_run", "label": "Family-run"}]'::jsonb,null,null,null,3,null,false,'Optional: any of these describe your business?',null,array['weddingwire-us','hitched','theknot (Support diversity)']::text[],31),
('common','team_size','Team size',null,'number','public_display',null,null,null,null,3,null,false,'How many people are on your wedding-day team?',null,null,32),
('common','weddings_per_year','Weddings per year',null,'number','intake_only',null,null,null,null,3,null,false,'How many weddings do you take per year?',null,null,33),
('common','peak_season_months','Busiest months',null,'multi_select','intake_only','[{"value": "jan", "label": "Jan"}, {"value": "feb", "label": "Feb"}, {"value": "mar", "label": "Mar"}, {"value": "apr", "label": "Apr"}, {"value": "may", "label": "May"}, {"value": "jun", "label": "Jun"}, {"value": "jul", "label": "Jul"}, {"value": "aug", "label": "Aug"}, {"value": "sep", "label": "Sep"}, {"value": "oct", "label": "Oct"}, {"value": "nov", "label": "Nov"}, {"value": "dec", "label": "Dec"}]'::jsonb,null,null,null,3,null,false,'Which months are you busiest?',null,null,34),
('common','lead_time_months','Minimum booking notice (months)',null,'number','public_display',null,'months',null,null,3,null,false,'How far ahead do couples need to book?',null,null,35),
('common','business_registered','Registered business',null,'boolean','intake_only',null,null,null,null,2,null,true,'Is your business officially registered in Vietnam?',null,null,36),
('common','business_registration_no','Business registration / tax code (MST)',null,'text','intake_only',null,null,null,null,3,null,true,'Your tax code (mã số thuế) helps us verify you. Optional.',null,null,37),
('common','liability_insurance','Liability insurance',null,'boolean','intake_only',null,null,null,null,3,null,false,'Do you carry public liability insurance?',null,array['weddingwire-us (venue amenity: Liability Insurance)']::text[],38),
('common','awards','Awards / press',null,'text','public_display',null,null,null,null,3,null,false,'Any awards or press features you want shown?',null,array['weddingwire-us','wedmegood']::text[],39),
('common','portfolio_url','Portfolio link',null,'url','public_display',null,null,null,null,1,null,false,'Link to your best work (website, Instagram, Facebook or Google Drive).',null,null,40),
('common','images_permission','OK for Vows in Vietnam to share your photos with credit',null,'boolean','intake_only',null,null,null,null,2,null,true,'May we share your images on our website and Instagram, always credited to you and linked back?',null,null,41),
('common','social_handle_for_credit','Instagram handle for photo credit',null,'text','intake_only',null,null,null,null,3,null,false,'What handle should we tag when we credit you?',null,null,42),
('common','listing_terms_accepted','Accepted listing terms',null,'boolean','intake_only',null,null,null,null,1,null,false,'Do you agree to the listing terms? (no payment, listing is free, we are not liable for vendor services)',null,null,43),
('common','consent_to_contact','Consent to be contacted by couples and by Vows in Vietnam',null,'boolean','intake_only',null,null,null,null,1,null,false,'Are you happy for couples to contact you through the site, and for us to message you about your listing?',null,null,44),
('venues','venue_type','Venue type',null,'multi_select','public_filter','[{"value": "beachfront_resort", "label": "Beachfront resort"}, {"value": "hotel_ballroom", "label": "Hotel ballroom"}, {"value": "boutique_hotel", "label": "Boutique hotel"}, {"value": "private_villa_estate", "label": "Private villa / estate"}, {"value": "garden", "label": "Garden"}, {"value": "rooftop", "label": "Rooftop"}, {"value": "heritage_french_colonial", "label": "Heritage / French colonial"}, {"value": "riverside", "label": "Riverside"}, {"value": "mountain_highland", "label": "Mountain / highland"}, {"value": "restaurant", "label": "Restaurant"}, {"value": "boat_junk_cruise", "label": "Boat / junk cruise"}, {"value": "ceremony_only_site", "label": "Ceremony-only site"}]'::jsonb,null,null,null,1,1,false,'What kind of venue are you?',null,array['theknot (Ballroom, Beach, Garden, Rooftop, Vineyard...)','hitched (Barn, Castle, Hotels...)','easyweddings (Beach, Garden, Rooftop, Winery...)','zola','weddingwire-in']::text[],1),
('venues','setting','Indoor / outdoor',null,'multi_select','public_filter','[{"value": "indoor", "label": "Indoor"}, {"value": "covered_outdoor", "label": "Covered outdoor"}, {"value": "uncovered_outdoor", "label": "Uncovered outdoor"}, {"value": "beachfront", "label": "Beachfront"}, {"value": "garden_lawn", "label": "Garden / lawn"}]'::jsonb,null,null,null,1,3,false,'Which spaces can you offer for ceremony and reception?',null,array['weddingwire-us','easyweddings (Indoor/Outdoor ceremony)']::text[],2),
('venues','capacity_seated','Seated guest capacity',null,'range','public_filter',null,'guests',0,null,1,2,false,'Smallest and largest seated wedding you can host?',null,array['weddingwire-us (0-99 ... 400+)','hitched','weddingwire-in','weddingbazaar','zola']::text[],3),
('venues','min_guests','Minimum guests / minimum spend',null,'range','public_display',null,'guests',0,null,2,null,false,'Is there a minimum number of guests or minimum spend?',null,null,4),
('venues','accommodation_onsite','Guest accommodation on site',null,'boolean','public_filter',null,null,null,null,1,4,false,'Can wedding guests stay on site?',null,array['weddingwire-us (Accommodations)','hitched (Overnight accommodation)','theknot (On-site accommodations)']::text[],5),
('venues','rooms_count','Number of guest rooms',null,'number','public_display',null,null,null,null,2,null,false,'How many rooms do you have?',null,null,6),
('venues','room_block_discount','Discounted room block for wedding groups',null,'boolean','public_display',null,null,null,null,3,null,false,'Do you offer a room discount for wedding guests?',null,array['theknot (Hotel room blocks)']::text[],7),
('venues','catering_policy','Catering policy',null,'single_select','public_filter','[{"value": "in_house_catering_only", "label": "In-house catering only"}, {"value": "outside_caterer_allowed_fee", "label": "Outside caterer allowed (fee)"}, {"value": "outside_caterer_allowed_free", "label": "Outside caterer allowed (free)"}, {"value": "venue_only_no_catering", "label": "Venue-only (no catering)"}]'::jsonb,null,null,null,1,5,false,'Do couples have to use your catering?',null,array['weddingwire-us (Catering Services)','hitched (In-house catering, Allows private catering)']::text[],8),
('venues','outside_vendors','Outside vendors (photographers, planners, decor)',null,'single_select','public_display','[{"value": "any_vendor_allowed", "label": "Any vendor allowed"}, {"value": "approved_list_only", "label": "Approved list only"}, {"value": "venue_provides_everything", "label": "Venue provides everything"}]'::jsonb,null,null,null,2,null,false,'Can couples bring their own vendors?',null,array['weddingwire-us (Outside Vendors)']::text[],9),
('venues','package_from','Wedding package from (per guest or per wedding)',null,'currency','public_filter',null,null,null,null,1,6,true,'What is your starting wedding package price, and is it per guest or per wedding?',null,array['weddingwire-us','theknot (Starting at)','weddingwire-in (per plate)']::text[],10),
('venues','venue_hire_fee','Venue hire fee only',null,'currency','public_display',null,null,null,null,2,null,false,'Hire fee without catering, if offered?',null,null,11),
('venues','rain_plan','Wet-weather / typhoon backup space',null,'boolean','public_filter',null,null,null,null,2,7,true,'Do you have an indoor or covered backup if it rains?',null,null,12),
('venues','sound_curfew','Music / sound curfew (time)',null,'text','public_display',null,null,null,null,2,null,true,'What time must music stop?',null,array['hitched (Entertainment licence, DJ facilities)']::text[],13),
('venues','nearest_airport','Nearest airport',null,'single_select','public_display','[{"value": "tan_son_nhat_sgn", "label": "Tan Son Nhat (SGN)"}, {"value": "noi_bai_han", "label": "Noi Bai (HAN)"}, {"value": "da_nang_dad", "label": "Da Nang (DAD)"}, {"value": "cam_ranh_cxr", "label": "Cam Ranh (CXR)"}, {"value": "phu_quoc_pqc", "label": "Phu Quoc (PQC)"}, {"value": "lien_khuong_dli", "label": "Lien Khuong (DLI)"}, {"value": "phu_bai_hui", "label": "Phu Bai (HUI)"}, {"value": "other", "label": "Other"}]'::jsonb,null,null,null,2,null,true,'Which airport do guests fly into?',null,null,14),
('venues','airport_minutes','Drive time from airport (minutes)',null,'number','public_display',null,'minutes',null,null,2,null,true,'How many minutes from that airport?',null,null,15),
('venues','legal_ceremony_support','Can host a legal registration / signing on site',null,'boolean','public_display',null,null,null,null,3,null,true,'Can an official registration or signing take place at your venue?',null,array['hitched (Civil ceremony licence)']::text[],16),
('venues','amenities','Amenities',null,'multi_select','public_filter','[{"value": "getting_ready_rooms", "label": "Getting-ready rooms"}, {"value": "wi_fi", "label": "Wi-Fi"}, {"value": "parking", "label": "Parking"}, {"value": "wheelchair_accessible", "label": "Wheelchair accessible"}, {"value": "pet_friendly", "label": "Pet friendly"}, {"value": "dance_floor", "label": "Dance floor"}, {"value": "sound_system", "label": "Sound system"}, {"value": "generator_backup", "label": "Generator backup"}, {"value": "swimming_pool", "label": "Swimming pool"}, {"value": "spa", "label": "Spa"}, {"value": "bar_service", "label": "Bar service"}, {"value": "event_planner_on_staff", "label": "Event planner on staff"}, {"value": "fireworks_lanterns_permitted", "label": "Fireworks / lanterns permitted"}, {"value": "overnight_stay_for_couple", "label": "Overnight stay for couple"}]'::jsonb,null,null,null,2,8,false,'Tick everything you offer.',null,array['weddingwire-us','hitched','theknot','weddingwire-in']::text[],17),
('venues','wedding_enquiry_email','Wedding enquiry email',null,'email','intake_only',null,null,null,null,1,null,true,'Which email should wedding enquiries go to?',null,null,18),
('planners','planning_services','Planning services',null,'multi_select','public_filter','[{"value": "full_planning", "label": "Full planning"}, {"value": "partial_planning", "label": "Partial planning"}, {"value": "day_of_coordination", "label": "Day-of coordination"}, {"value": "destination_planning", "label": "Destination planning"}, {"value": "elopement_micro_wedding", "label": "Elopement / micro-wedding"}, {"value": "vow_renewal", "label": "Vow renewal"}, {"value": "welcome_farewell_events", "label": "Welcome & farewell events"}, {"value": "guest_travel_hotel_logistics", "label": "Guest travel & hotel logistics"}, {"value": "vendor_booking_only", "label": "Vendor booking only"}, {"value": "styling_design", "label": "Styling & design"}]'::jsonb,null,null,null,1,1,false,'Which planning services do you offer?',null,array['weddingwire-us (Full, Partial, Day-of)','weddingwire-in','myoverseaswedding']::text[],1),
('planners','legal_paperwork_help','Helps with marriage paperwork / legal registration',null,'boolean','public_filter',null,null,null,null,1,2,true,'Do you help foreign couples with legal marriage paperwork in Vietnam?',null,array['gap']::text[],2),
('planners','cultural_ceremonies','Vietnamese ceremonies you can organise',null,'multi_select','public_filter','[{"value": "tea_ceremony_le_gia_tien", "label": "Tea ceremony (Le gia tien)"}, {"value": "engagement_an_hoi", "label": "Engagement (An hoi)"}, {"value": "procession_ruoc_dau", "label": "Procession (Ruoc dau)"}, {"value": "ancestral_altar_ceremony", "label": "Ancestral altar ceremony"}, {"value": "ao_dai_styling", "label": "Ao dai styling"}, {"value": "fusion_western_vietnamese", "label": "Fusion Western + Vietnamese"}]'::jsonb,null,null,null,2,5,true,'Which Vietnamese traditions can you include?',null,null,3),
('planners','wedding_styles','Wedding styles',null,'multi_select','public_filter','[{"value": "beach", "label": "Beach"}, {"value": "boho", "label": "Boho"}, {"value": "luxury", "label": "Luxury"}, {"value": "intimate_elopement", "label": "Intimate / elopement"}, {"value": "traditional_vietnamese", "label": "Traditional Vietnamese"}, {"value": "garden", "label": "Garden"}, {"value": "tropical", "label": "Tropical"}, {"value": "modern_minimal", "label": "Modern minimal"}, {"value": "cultural_fusion", "label": "Cultural fusion"}]'::jsonb,null,null,null,2,4,false,'Which styles do you do best?',null,array['easyweddings','bridebook','zola']::text[],4),
('planners','guest_count','Guest numbers you plan for',null,'range','public_filter',null,'guests',0,null,1,3,false,'Smallest and largest guest count you take on?',null,array['weddingwire-us','weddingbazaar']::text[],5),
('planners','min_budget','Minimum wedding budget you work with',null,'currency','public_filter',null,null,null,null,1,6,true,'What is the lowest total wedding budget you plan for?',null,array['weddingbazaar','weddingwire-in']::text[],6),
('planners','fee_model','Planning fee model',null,'single_select','public_display','[{"value": "flat_fee", "label": "Flat fee"}, {"value": "percentage_of_budget", "label": "Percentage of budget"}, {"value": "hourly", "label": "Hourly"}, {"value": "package_tiers", "label": "Package tiers"}]'::jsonb,null,null,null,2,null,false,'How do you charge your planning fee?',null,null,7),
('planners','fee_percent','Planning fee percent (if %)',null,'number','public_display',null,'%',null,null,3,null,false,'If you charge a percentage, what percent?',null,null,8),
('planners','vendor_network','Has vetted vendor network (photo, decor, hair, etc.)',null,'boolean','public_display',null,null,null,null,2,null,false,'Do you have trusted vendors you work with regularly?',null,null,9),
('planners','on_site_team_english','English-speaking coordinator on the day',null,'boolean','public_filter',null,null,null,null,1,7,true,'Will an English-speaking coordinator be on site on the wedding day?',null,null,10),
('planners','guest_travel_support','Helps guests with flights, hotels, transfers',null,'boolean','public_display',null,null,null,null,3,null,true,'Do you help guests with hotels and transfers?',null,null,11),
('planners','site_visits','Offers venue site visits / video walk-throughs for overseas couples',null,'boolean','public_display',null,null,null,null,2,null,true,'Can you do video walk-throughs for couples who cannot visit?',null,null,12),
('planners','weddings_for_foreigners','Weddings for overseas couples (count)',null,'number','public_display',null,null,null,null,2,null,true,'How many weddings have you planned for overseas couples?',null,null,13),
('photographers','photo_style','Photography style',null,'multi_select','public_filter','[{"value": "documentary_photojournalistic", "label": "Documentary / photojournalistic"}, {"value": "fine_art", "label": "Fine art"}, {"value": "editorial", "label": "Editorial"}, {"value": "film", "label": "Film"}, {"value": "natural_candid", "label": "Natural / candid"}, {"value": "traditional_posed", "label": "Traditional / posed"}, {"value": "cinematic", "label": "Cinematic"}, {"value": "vintage", "label": "Vintage"}]'::jsonb,null,null,null,1,1,false,'Which words describe your style?',null,array['weddingwire-us (Contemporary, Film, Natural, Photojournalism, Traditional, Vintage)','zola (Classic, Editorial, Photojournalistic)','weddingwire-in (Traditional, Candid, Cinematographic)']::text[],1),
('photographers','photo_services','Services included',null,'multi_select','public_filter','[{"value": "pre_wedding_engagement_shoot", "label": "Pre-wedding / engagement shoot"}, {"value": "bridal_portraits", "label": "Bridal portraits"}, {"value": "elopement", "label": "Elopement"}, {"value": "drone", "label": "Drone"}, {"value": "second_shooter", "label": "Second shooter"}, {"value": "same_day_edits", "label": "Same-day edits"}, {"value": "online_gallery", "label": "Online gallery"}, {"value": "printed_albums", "label": "Printed albums"}, {"value": "prints", "label": "Prints"}, {"value": "raw_files", "label": "Raw files"}, {"value": "film_photography", "label": "Film photography"}, {"value": "social_media_sharing", "label": "Social-media sharing"}]'::jsonb,null,null,null,1,2,false,'What can couples add to a package?',null,array['weddingwire-us','theknot (Drone, Film, Second shooter, Same-day edits, Albums, Online proofing)']::text[],2),
('photographers','includes_video','Also offers video',null,'boolean','public_filter',null,null,null,null,2,5,false,'Do you also film weddings?',null,array['weddingwire-us (Video)']::text[],3),
('photographers','coverage_hours','Hours of coverage in packages',null,'range','public_display',null,'hours',0,null,2,null,false,'Shortest and longest coverage you offer?',null,null,4),
('photographers','delivery_days','Delivery time (days)',null,'number','public_filter',null,'days',null,null,2,4,false,'How many days until couples get their gallery?',null,null,5),
('photographers','photos_delivered','Edited photos delivered',null,'range','public_display',null,'photos',0,null,3,null,false,'Roughly how many edited photos per wedding?',null,null,6),
('photographers','preshoot_locations','Pre-wedding / couple-shoot locations',null,'multi_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,1,3,true,'Where can you do a couple shoot (sunrise beach, old town, rice fields, etc.)?',null,null,7),
('photographers','travel_destination_weddings','Travels for destination weddings',null,'boolean','public_filter',null,null,null,null,1,6,true,'Will you travel to another city for a wedding?',null,array['weddingwire-us (Destination / Travel)']::text[],8),
('photographers','sunrise_sunset','Sunrise / golden-hour sessions',null,'boolean','public_display',null,null,null,null,3,null,true,'Do you offer sunrise or golden-hour sessions?',null,null,9),
('photographers','usage_rights','Image usage rights',null,'single_select','intake_only','[{"value": "couple_gets_personal_print_share_rights", "label": "Couple gets personal print + share rights"}, {"value": "photographer_keeps_commercial_rights_portfolio_social", "label": "Photographer keeps commercial rights (portfolio/social)"}, {"value": "full_buyout", "label": "Full buyout"}]'::jsonb,null,null,null,3,null,false,'What can couples and you do with the photos?',null,null,10),
('videographers','video_style','Video style',null,'multi_select','public_filter','[{"value": "cinematic", "label": "Cinematic"}, {"value": "documentary", "label": "Documentary"}, {"value": "storytelling", "label": "Storytelling"}, {"value": "highlight_film", "label": "Highlight film"}, {"value": "traditional_full_length", "label": "Traditional full-length"}, {"value": "short_form_reels", "label": "Short-form (reels)"}]'::jsonb,null,null,null,1,1,false,'Which words describe your films?',null,array['weddingwire-us (Cinematic, Documentary, Short Form, Storytelling, Traditional)','weddingwire-in']::text[],1),
('videographers','video_services','Services included',null,'multi_select','public_filter','[{"value": "drone_footage", "label": "Drone footage"}, {"value": "full_feature_film", "label": "Full-feature film"}, {"value": "highlight_video", "label": "Highlight video"}, {"value": "raw_footage", "label": "Raw footage"}, {"value": "multiple_cameras", "label": "Multiple cameras"}, {"value": "multiple_locations", "label": "Multiple locations"}, {"value": "same_day_edit", "label": "Same-day edit"}, {"value": "live_stream", "label": "Live-stream"}, {"value": "teaser_reel", "label": "Teaser / reel"}, {"value": "recorded_vows_audio", "label": "Recorded vows audio"}]'::jsonb,null,null,null,1,2,false,'What can couples include?',null,array['weddingwire-us','weddingwire-in (Live screening)']::text[],2),
('videographers','live_stream','Live-streaming for family overseas',null,'boolean','public_filter',null,null,null,null,1,3,true,'Can you live-stream the ceremony for family who could not travel?',null,array['weddingwire-in (Live Screening)']::text[],3),
('videographers','delivery_weeks','Delivery time (weeks)',null,'number','public_filter',null,'weeks',null,null,2,4,false,'How many weeks until the film is delivered?',null,null,4),
('videographers','film_length','Highlight film length (minutes)',null,'range','public_display',null,'minutes',0,null,3,null,false,'Typical highlight film length?',null,null,5),
('videographers','resolution','Max resolution',null,'single_select','public_display','[{"value": "1080p", "label": "1080p"}, {"value": "4k", "label": "4K"}, {"value": "6k", "label": "6K+"}]'::jsonb,null,null,null,3,null,false,'What resolution do you shoot and deliver?',null,null,6),
('videographers','travel_destination_weddings','Travels for destination weddings',null,'boolean','public_filter',null,null,null,null,2,5,true,'Will you travel to another city for a wedding?',null,array['weddingwire-us (Multi. Locations)']::text[],7),
('florists','floral_services','Floral services',null,'multi_select','public_filter','[{"value": "bridal_bouquet", "label": "Bridal bouquet"}, {"value": "boutonnieres_corsages", "label": "Boutonnieres & corsages"}, {"value": "ceremony_arch_backdrop", "label": "Ceremony arch / backdrop"}, {"value": "aisle_decor", "label": "Aisle decor"}, {"value": "centerpieces", "label": "Centerpieces"}, {"value": "flower_crowns", "label": "Flower crowns"}, {"value": "petals", "label": "Petals"}, {"value": "large_installations", "label": "Large installations"}, {"value": "non_floral_foliage", "label": "Non-floral / foliage"}, {"value": "artificial_silk", "label": "Artificial / silk"}, {"value": "dried_flowers", "label": "Dried flowers"}]'::jsonb,null,null,null,1,1,false,'What floral work do you offer?',null,array['weddingwire-us (Aisle, Altar, Bouquets, Boutonnieres, Centerpieces, Flower Crowns...)']::text[],1),
('florists','flower_sourcing','Flower sourcing',null,'multi_select','public_filter','[{"value": "local_vietnamese_e_g_da_lat", "label": "Local Vietnamese (e.g. Da Lat)"}, {"value": "imported", "label": "Imported"}, {"value": "mixed", "label": "Mixed"}, {"value": "dried_artificial", "label": "Dried / artificial"}]'::jsonb,null,null,null,2,2,true,'Where do your flowers come from?',null,null,2),
('florists','heat_hardy','Designs suited to heat / humidity (beach & outdoor)',null,'boolean','public_filter',null,null,null,null,2,3,true,'Can you create arrangements that last in heat and humidity?',null,null,3),
('florists','setup_teardown','Setup and teardown included',null,'boolean','public_display',null,null,null,null,2,null,false,'Is setup and breakdown included?',null,null,4),
('florists','delivery_regions','Delivers / installs in',null,'multi_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,1,4,true,'Which places do you deliver and install in?',null,null,5),
('florists','prop_rental','Props / furniture rental',null,'boolean','public_display',null,null,null,null,3,null,false,'Do you also rent props or furniture?',null,null,6),
('florists','min_order','Minimum order',null,'currency','public_display',null,null,null,null,3,null,false,'Smallest booking you take?',null,null,7),
('hair_makeup','hmu_services','Services',null,'multi_select','public_filter','[{"value": "bridal_makeup", "label": "Bridal makeup"}, {"value": "bridal_hair", "label": "Bridal hair"}, {"value": "hair_makeup_trial", "label": "Hair & makeup trial"}, {"value": "bridesmaids_family", "label": "Bridesmaids / family"}, {"value": "groom_grooming", "label": "Groom grooming"}, {"value": "airbrush_makeup", "label": "Airbrush makeup"}, {"value": "lashes", "label": "Lashes"}, {"value": "hair_extensions", "label": "Hair extensions"}, {"value": "ao_dai_styling", "label": "Ao dai styling"}, {"value": "nails", "label": "Nails"}, {"value": "skincare_prep", "label": "Skincare prep"}]'::jsonb,null,null,null,1,1,false,'Which services do you offer?',null,array['weddingwire-us (Beauty & health: hair, makeup, trial, on-site)']::text[],1),
('hair_makeup','on_location','Comes to hotel / venue',null,'boolean','public_filter',null,null,null,null,1,2,true,'Will you come to the bride’s hotel or venue?',null,array['weddingwire-us (On-Site Hair/Makeup)']::text[],2),
('hair_makeup','trial_offered','Trial available (in person or video)',null,'boolean','public_filter',null,null,null,null,2,3,true,'Can the bride do a trial first, including by video?',null,array['weddingwire-us (Hair Trial / Makeup Trial)']::text[],3),
('hair_makeup','western_hair_skin_experience','Experience with Western skin tones & hair types',null,'boolean','public_filter',null,null,null,null,1,4,true,'Have you done makeup/hair for Western brides (fair or olive skin, blonde/red/fine hair, etc.)?',null,array['gap']::text[],4),
('hair_makeup','humidity_proof','Humidity-proof / long-wear techniques',null,'boolean','public_display',null,null,null,null,2,null,true,'Do you use long-wear, humidity-proof makeup for outdoor weddings?',null,null,5),
('hair_makeup','party_size','Bridal party members per day',null,'number','public_display',null,null,null,null,2,null,false,'How many people can you do on the morning?',null,null,6),
('hair_makeup','early_start','Early start (before 5am for sunrise)',null,'boolean','public_display',null,null,null,null,3,null,true,'Can you start before 5am?',null,null,7),
('hair_makeup','price_per_bride','Price for bride (hair + makeup)',null,'currency','public_display',null,null,null,null,2,null,false,'Price for the bride?',null,null,8),
('hair_makeup','stays_all_day','Stays for touch-ups',null,'boolean','public_display',null,null,null,null,3,null,false,'Can you stay for touch-ups?',null,null,9),
('celebrants_mcs','role','Role',null,'multi_select','public_filter','[{"value": "symbolic_ceremony_celebrant", "label": "Symbolic ceremony celebrant"}, {"value": "officiant_non_religious", "label": "Officiant (non-religious)"}, {"value": "religious_officiant", "label": "Religious officiant"}, {"value": "mc_host", "label": "MC / host"}, {"value": "bilingual_mc_interpreter", "label": "Bilingual MC / interpreter"}, {"value": "vow_renewal_host", "label": "Vow-renewal host"}]'::jsonb,null,null,null,1,1,false,'Which roles do you do?',null,array['weddingwire-us (Types)','easyweddings']::text[],1),
('celebrants_mcs','ceremony_types','Ceremony types',null,'multi_select','public_filter','[{"value": "symbolic_non_legal", "label": "Symbolic (non-legal)"}, {"value": "vow_renewal", "label": "Vow renewal"}, {"value": "interfaith", "label": "Interfaith"}, {"value": "non_religious", "label": "Non-religious"}, {"value": "traditional_vietnamese", "label": "Traditional Vietnamese"}, {"value": "religious", "label": "Religious"}]'::jsonb,null,null,null,2,3,false,'Which ceremony types do you perform?',null,array['weddingwire-us (Non-religious, Interfaith, Vow Renewal, Civil Union)']::text[],2),
('celebrants_mcs','religions','Religions / traditions supported',null,'multi_select','public_filter','[{"value": "buddhist", "label": "Buddhist"}, {"value": "catholic", "label": "Catholic"}, {"value": "christian", "label": "Christian"}, {"value": "hindu", "label": "Hindu"}, {"value": "jewish", "label": "Jewish"}, {"value": "islam", "label": "Islam"}, {"value": "non_religious", "label": "Non-religious"}, {"value": "other", "label": "Other"}]'::jsonb,null,null,null,3,null,false,'Which religions can you officiate?',null,array['weddingwire-us (Religions)']::text[],3),
('celebrants_mcs','gender','Gender',null,'single_select','public_filter','[{"value": "female", "label": "Female"}, {"value": "male", "label": "Male"}, {"value": "non_binary", "label": "Non-binary"}, {"value": "prefer_not_to_say", "label": "Prefer not to say"}]'::jsonb,null,null,null,3,4,false,'Optional: your gender, so couples can choose?',null,array['easyweddings (Female / Male filter)']::text[],4),
('celebrants_mcs','interpretation','Interprets between English and Vietnamese live',null,'boolean','public_filter',null,null,null,null,1,2,true,'Can you interpret live between English and Vietnamese during the ceremony and reception?',null,array['weddingwire-us (Bilingual)']::text[],5),
('celebrants_mcs','custom_script','Writes a custom ceremony script',null,'boolean','public_display',null,null,null,null,2,null,false,'Do you write a custom ceremony with the couple?',null,null,6),
('celebrants_mcs','rehearsal','Attends rehearsal',null,'boolean','public_display',null,null,null,null,3,null,false,'Do you attend rehearsal?',null,array['weddingwire-us (Ceremony Rehearsal)']::text[],7),
('celebrants_mcs','tone','Tone',null,'multi_select','public_filter','[{"value": "heartfelt", "label": "Heartfelt"}, {"value": "humorous", "label": "Humorous"}, {"value": "formal", "label": "Formal"}, {"value": "relaxed", "label": "Relaxed"}, {"value": "short_sweet", "label": "Short & sweet"}]'::jsonb,null,null,null,2,5,false,'How would you describe your tone?',null,null,8),
('celebrants_mcs','sound_included','Brings own microphone / PA',null,'boolean','public_display',null,null,null,null,3,null,false,'Do you bring your own microphone?',null,null,9),
('celebrants_mcs','legal_status','Can legally marry couples in Vietnam',null,'boolean','intake_only',null,null,null,null,3,null,true,'Do you hold any official authority to register marriages? (Most celebrants do not; we will not claim legal status unless confirmed.)','Do not show publicly unless verified.',null,10),
('celebrants_mcs','fee','Fee for ceremony or MC job',null,'currency','public_display',null,null,null,null,2,null,true,'What is your fee?',null,null,11),
('catering','cuisines','Cuisines',null,'multi_select','public_filter','[{"value": "vietnamese", "label": "Vietnamese"}, {"value": "western", "label": "Western"}, {"value": "australian_bbq", "label": "Australian BBQ"}, {"value": "italian", "label": "Italian"}, {"value": "french", "label": "French"}, {"value": "japanese", "label": "Japanese"}, {"value": "korean", "label": "Korean"}, {"value": "indian", "label": "Indian"}, {"value": "chinese", "label": "Chinese"}, {"value": "seafood", "label": "Seafood"}, {"value": "fusion", "label": "Fusion"}, {"value": "vegetarian", "label": "Vegetarian"}, {"value": "halal", "label": "Halal"}]'::jsonb,null,null,null,1,1,false,'Which cuisines can you serve?',null,array['weddingwire-us (Cuisines)','weddingwire-in (food type)']::text[],1),
('catering','service_style','Service styles',null,'multi_select','public_filter','[{"value": "plated", "label": "Plated"}, {"value": "buffet", "label": "Buffet"}, {"value": "food_stations", "label": "Food stations"}, {"value": "family_style_banquet", "label": "Family-style / banquet"}, {"value": "cocktail_canap_s", "label": "Cocktail & canapés"}, {"value": "bbq_seafood_grill", "label": "BBQ / seafood grill"}, {"value": "kids_menu", "label": "Kids menu"}]'::jsonb,null,null,null,1,2,false,'How do you serve food?',null,array['weddingwire-us (Plated, Buffet, Stations, Hors d’oeuvres)']::text[],2),
('catering','dietary','Dietary needs catered',null,'multi_select','public_filter','[{"value": "vegetarian", "label": "Vegetarian"}, {"value": "vegan", "label": "Vegan"}, {"value": "gluten_free", "label": "Gluten-free"}, {"value": "halal", "label": "Halal"}, {"value": "kosher", "label": "Kosher"}, {"value": "nut_free", "label": "Nut-free"}, {"value": "lactose_free", "label": "Lactose-free"}, {"value": "shellfish_free", "label": "Shellfish-free"}]'::jsonb,null,null,null,1,3,false,'Which dietary needs can you handle safely?',null,array['weddingwire-us (Dietary Needs)','weddingwire-in']::text[],3),
('catering','bar_services','Bar services',null,'multi_select','public_filter','[{"value": "bartenders", "label": "Bartenders"}, {"value": "open_bar", "label": "Open bar"}, {"value": "signature_cocktails", "label": "Signature cocktails"}, {"value": "wine_pairing", "label": "Wine pairing"}, {"value": "champagne_toast", "label": "Champagne toast"}, {"value": "imported_spirits", "label": "Imported spirits"}, {"value": "beer_local_drinks", "label": "Beer & local drinks"}]'::jsonb,null,null,null,2,4,false,'Which bar services do you offer?',null,array['weddingwire-us (Bartender, Open Bar, Signature Drink, Champagne Toast)']::text[],4),
('catering','per_guest_price','Price per guest',null,'currency','public_filter',null,null,null,null,1,5,true,'Typical price per guest?',null,array['weddingwire-in (per plate)','weddingbazaar (Budget - Per Plate)']::text[],5),
('catering','guest_range','Guests you cater',null,'range','public_display',null,'guests',0,null,2,null,false,'Smallest and largest guest count?',null,null,6),
('catering','tastings','Tastings offered',null,'boolean','public_filter',null,null,null,null,2,6,false,'Do you offer tastings (in person or video)?',null,array['weddingwire-us (Tastings)']::text[],7),
('catering','staff_rentals_included','Staff, tables, chairs and linen included',null,'boolean','public_display',null,null,null,null,2,null,false,'Are staff and rentals included?',null,null,8),
('catering','menu_in_english','English menu',null,'boolean','public_display',null,null,null,null,2,null,true,'Is your menu available in English?',null,null,9),
('catering','food_safety_cert','Food-safety certificate',null,'boolean','intake_only',null,null,null,null,3,null,true,'Do you hold a food-safety certificate (VSATTP)?',null,null,10),
('catering','travel_catering_regions','Regions you cater in',null,'multi_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,2,7,true,'Where will you cater?',null,null,11),
('music','act_type','Act type',null,'multi_select','public_filter','[{"value": "dj", "label": "DJ"}, {"value": "live_band", "label": "Live band"}, {"value": "acoustic_solo_duo", "label": "Acoustic solo / duo"}, {"value": "string_quartet", "label": "String quartet"}, {"value": "traditional_vietnamese_instruments", "label": "Traditional Vietnamese instruments"}, {"value": "singer", "label": "Singer"}, {"value": "saxophone_violin", "label": "Saxophone / violin"}, {"value": "mc_dj", "label": "MC + DJ"}, {"value": "ceremony_musician", "label": "Ceremony musician"}]'::jsonb,null,null,null,1,1,false,'What type of act are you?',null,array['weddingwire-us (DJs, Bands, Ceremony Music)','weddingwire-in (Music, DJ)']::text[],1),
('music','genres','Genres',null,'multi_select','public_filter','[{"value": "pop_top_40", "label": "Pop / Top 40"}, {"value": "v_pop", "label": "V-pop"}, {"value": "k_pop", "label": "K-pop"}, {"value": "acoustic", "label": "Acoustic"}, {"value": "jazz", "label": "Jazz"}, {"value": "classical", "label": "Classical"}, {"value": "rock", "label": "Rock"}, {"value": "edm", "label": "EDM"}, {"value": "r_b_soul", "label": "R&B / Soul"}, {"value": "latin", "label": "Latin"}, {"value": "oldies", "label": "Oldies"}, {"value": "ballads", "label": "Ballads"}]'::jsonb,null,null,null,1,2,false,'Which genres do you play?',null,array['weddingwire-us (Music Genres)','weddingbazaar (Genres)','weddingwire-in (Bollywood, EDM...)']::text[],2),
('music','performance_parts','Parts of the day covered',null,'multi_select','public_filter','[{"value": "ceremony", "label": "Ceremony"}, {"value": "cocktail_hour", "label": "Cocktail hour"}, {"value": "reception", "label": "Reception"}, {"value": "after_party", "label": "After-party"}]'::jsonb,null,null,null,2,3,false,'Which parts of the day do you play?',null,null,3),
('music','equipment','Equipment you bring',null,'multi_select','public_filter','[{"value": "pa_sound_system", "label": "PA sound system"}, {"value": "wireless_mics", "label": "Wireless mics"}, {"value": "dj_lighting", "label": "DJ lighting"}, {"value": "led_screen_projector", "label": "LED screen / projector"}, {"value": "karaoke", "label": "Karaoke"}, {"value": "dance_floor", "label": "Dance floor"}]'::jsonb,null,null,null,2,4,false,'What do you bring?',null,array['weddingwire-in (Sound system, Lighting, LED screens, Karaoke, Dance floor)']::text[],4),
('music','mc_included','MC / emcee included',null,'boolean','public_filter',null,null,null,null,2,5,true,'Do you also MC?',null,null,5),
('music','english_mc','Can MC in English',null,'boolean','public_filter',null,null,null,null,1,6,true,'Can you MC in English?',null,null,6),
('music','song_languages','Song languages',null,'multi_select','public_display','[{"value": "english", "label": "English"}, {"value": "vietnamese", "label": "Vietnamese"}, {"value": "korean", "label": "Korean"}, {"value": "japanese", "label": "Japanese"}, {"value": "chinese", "label": "Chinese"}, {"value": "french", "label": "French"}, {"value": "other", "label": "Other"}]'::jsonb,null,null,null,2,null,true,'Which languages can you sing or play requests in?',null,null,7),
('music','playlist_requests','Takes custom playlist / requests',null,'boolean','public_display',null,null,null,null,3,null,false,'Do you take custom playlists and requests?',null,null,8),
('music','set_hours','Hours per booking',null,'range','public_display',null,'hours',0,null,2,null,false,'Shortest and longest booking?',null,null,9),
('music','price_per_set','Price per booking',null,'currency','public_display',null,null,null,null,2,null,false,'Starting price per booking?',null,array['weddingwire-us','weddingwire-in']::text[],10),
('music','overtime_rate','Overtime rate (per hour)',null,'currency','intake_only',null,null,null,null,3,null,false,'Overtime per hour?',null,null,11),
('dresses_tailors','offerings','What you offer',null,'multi_select','public_filter','[{"value": "custom_wedding_dress", "label": "Custom wedding dress"}, {"value": "ready_to_wear_sample", "label": "Ready-to-wear / sample"}, {"value": "rental", "label": "Rental"}, {"value": "ao_dai", "label": "Ao dai"}, {"value": "groom_suits_tuxedos", "label": "Groom suits & tuxedos"}, {"value": "bridesmaid_dresses", "label": "Bridesmaid dresses"}, {"value": "family_outfits", "label": "Family outfits"}, {"value": "accessories_veils_shoes", "label": "Accessories (veils, shoes)"}, {"value": "alterations", "label": "Alterations"}]'::jsonb,null,null,null,1,1,false,'What do you sell or rent?',null,array['weddingwire-us (Full Customization, Sample Gowns, Rentals, Alterations, Veils, Shoes)','weddingbazaar (Outfit Type)']::text[],1),
('dresses_tailors','made_to_measure_days','Made-to-measure turnaround (days)',null,'number','public_filter',null,'days',null,null,1,2,true,'How many days to make a custom outfit?',null,null,2),
('dresses_tailors','express_alterations_hours','Express alterations (hours)',null,'number','public_filter',null,'hours',null,null,2,3,true,'Fastest alteration turnaround?',null,null,3),
('dresses_tailors','fitting_options','Fittings',null,'multi_select','public_filter','[{"value": "in_shop", "label": "In shop"}, {"value": "hotel_visit", "label": "Hotel visit"}, {"value": "video_fitting", "label": "Video fitting"}, {"value": "send_measurements", "label": "Send measurements"}]'::jsonb,null,null,null,2,4,true,'How can couples fit with you if they arrive days before?',null,null,4),
('dresses_tailors','plus_size','Plus-size range',null,'boolean','public_filter',null,null,null,null,2,5,false,'Do you cater for plus-size?',null,array['weddingwire-us (Plus Size Gowns)']::text[],5),
('dresses_tailors','ships_overseas','Ships outfit overseas',null,'boolean','public_filter',null,null,null,null,2,6,true,'Can you ship outfits to Australia / overseas?',null,null,6),
('dresses_tailors','delivery_to_hotel','Delivers to hotel',null,'boolean','public_display',null,null,null,null,2,null,true,'Can you deliver to the couple’s hotel?',null,null,7),
('dresses_tailors','dress_price_from','Dress starting price',null,'currency','public_display',null,null,null,null,2,null,false,'Starting price for a wedding dress?',null,null,8),
('dresses_tailors','suit_price_from','Suit starting price',null,'currency','public_display',null,null,null,null,2,null,false,'Starting price for a suit?',null,null,9),
('dresses_tailors','designs_for_western_sizing','Experience with Western sizing & fit',null,'boolean','public_filter',null,null,null,null,2,7,true,'Do you regularly fit Western body sizes?',null,null,10),
('cakes','cake_products','Products',null,'multi_select','public_filter','[{"value": "wedding_cake", "label": "Wedding cake"}, {"value": "cupcakes", "label": "Cupcakes"}, {"value": "dessert_table", "label": "Dessert table"}, {"value": "macarons", "label": "Macarons"}, {"value": "cookies", "label": "Cookies"}, {"value": "pastries", "label": "Pastries"}, {"value": "cake_cutting_display_cake", "label": "Cake-cutting display cake"}]'::jsonb,null,null,null,1,1,false,'What do you make?',null,array['weddingwire-us (Desserts)']::text[],1),
('cakes','cake_dietary','Dietary options',null,'multi_select','public_filter','[{"value": "gluten_free", "label": "Gluten-free"}, {"value": "vegan", "label": "Vegan"}, {"value": "dairy_free", "label": "Dairy-free"}, {"value": "nut_free", "label": "Nut-free"}, {"value": "sugar_reduced", "label": "Sugar-reduced"}]'::jsonb,null,null,null,1,2,false,'Which dietary options do you offer?',null,array['weddingwire-us (Dietary Needs)']::text[],2),
('cakes','heat_stable','Heat-stable for outdoor / tropical venues',null,'boolean','public_filter',null,null,null,null,1,3,true,'Can your cakes last in heat and humidity outdoors?',null,null,3),
('cakes','delivery_refrigerated','Refrigerated delivery',null,'boolean','public_display',null,null,null,null,2,null,true,'Do you deliver in a chilled vehicle?',null,null,4),
('cakes','cake_delivery_regions','Delivers to',null,'multi_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,1,4,true,'Where do you deliver?',null,null,5),
('cakes','servings','Servings range',null,'range','public_display',null,'servings',0,null,2,null,false,'Smallest and largest cake (servings)?',null,null,6),
('cakes','tasting','Tasting offered',null,'boolean','public_filter',null,null,null,null,3,5,false,'Do you offer tastings?',null,null,7),
('cakes','lead_time_days','Lead time (days)',null,'number','public_display',null,'days',null,null,2,null,false,'How many days notice do you need?',null,null,8),
('cakes','price_per_slice','Price per serving',null,'currency','public_display',null,null,null,null,2,null,true,'Price per serving?',null,array['weddingwire-us (price bands)']::text[],9),
('transport','vehicle_types','Vehicles',null,'multi_select','public_filter','[{"value": "luxury_sedan", "label": "Luxury sedan"}, {"value": "classic_vintage_car", "label": "Classic / vintage car"}, {"value": "suv", "label": "SUV"}, {"value": "limo", "label": "Limo"}, {"value": "minivan_van", "label": "Minivan / van"}, {"value": "coach_bus", "label": "Coach / bus"}, {"value": "vespa_motorbike", "label": "Vespa / motorbike"}, {"value": "cyclo", "label": "Cyclo"}, {"value": "golf_buggy", "label": "Golf buggy"}, {"value": "boat_junk", "label": "Boat / junk"}]'::jsonb,null,null,null,1,1,false,'Which vehicles do you have?',null,array['weddingwire-us (Classic Car, Limo, Sedan, Shuttle, Van, Motor Coach)']::text[],1),
('transport','passenger_capacity','Passenger capacity',null,'range','public_filter',null,'passengers',1,null,2,2,false,'Smallest and largest vehicle (passengers)?',null,null,2),
('transport','english_driver','English-speaking driver / coordinator',null,'boolean','public_filter',null,null,null,null,1,3,true,'Is there an English-speaking driver or coordinator?',null,null,3),
('transport','airport_transfers','Airport transfers',null,'boolean','public_filter',null,null,null,null,1,4,true,'Do you do airport transfers for guests?',null,null,4),
('transport','guest_shuttle','Guest shuttle service',null,'boolean','public_filter',null,null,null,null,2,5,false,'Can you run a shuttle between hotel and venue?',null,null,5),
('transport','car_decoration','Wedding decoration for car',null,'boolean','public_display',null,null,null,null,3,null,false,'Do you decorate the wedding car?',null,null,6),
('transport','hourly_rate','Hourly rate',null,'currency','public_display',null,null,null,null,2,null,false,'Hourly rate?',null,null,7),
('transport','min_hours','Minimum hours',null,'number','public_display',null,'hours',null,null,3,null,false,'Minimum booking hours?',null,null,8),
('transport','fuel_tolls_included','Fuel & tolls included',null,'boolean','public_display',null,null,null,null,3,null,true,'Are fuel and tolls included?',null,null,9),
('transport','transport_regions','Operates in',null,'multi_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,1,6,true,'Where do you operate?',null,null,10),
('transport','transport_licensed','Licensed transport operator',null,'boolean','intake_only',null,null,null,null,3,null,true,'Do you hold a transport business licence?',null,null,11),
('decor_lighting','decor_services','Services',null,'multi_select','public_filter','[{"value": "ceremony_backdrop_arch", "label": "Ceremony backdrop / arch"}, {"value": "aisle_styling", "label": "Aisle styling"}, {"value": "table_styling", "label": "Table styling"}, {"value": "draping_fabric", "label": "Draping / fabric"}, {"value": "neon_sign", "label": "Neon sign"}, {"value": "fairy_lights", "label": "Fairy lights"}, {"value": "uplighting", "label": "Uplighting"}, {"value": "led_screen_projection", "label": "LED screen / projection"}, {"value": "sound_pa_hire", "label": "Sound / PA hire"}, {"value": "stage", "label": "Stage"}, {"value": "furniture_hire", "label": "Furniture hire"}, {"value": "tent_marquee", "label": "Tent / marquee"}]'::jsonb,null,null,null,1,1,false,'Which services do you offer?',null,array['theknot (Decor)','weddingwire-us (Lighting & Decor)','wedmegood (Decorators)']::text[],1),
('decor_lighting','decor_styles','Styles',null,'multi_select','public_filter','[{"value": "tropical", "label": "Tropical"}, {"value": "boho", "label": "Boho"}, {"value": "minimal_modern", "label": "Minimal modern"}, {"value": "luxury", "label": "Luxury"}, {"value": "rustic", "label": "Rustic"}, {"value": "garden", "label": "Garden"}, {"value": "traditional_vietnamese_red_gold", "label": "Traditional Vietnamese (red & gold)"}, {"value": "fairytale", "label": "Fairytale"}]'::jsonb,null,null,null,2,2,false,'Which styles do you do?',null,null,2),
('decor_lighting','own_inventory','Owns inventory (not sub-hire)',null,'boolean','public_display',null,null,null,null,2,null,false,'Do you own your own props and equipment?',null,null,3),
('decor_lighting','package_model','Booking model',null,'single_select','public_filter','[{"value": "full_styling", "label": "Full styling"}, {"value": "hire_only", "label": "Hire only"}, {"value": "hire_install", "label": "Hire + install"}, {"value": "diy_kit", "label": "DIY kit"}]'::jsonb,null,null,null,2,3,false,'How do couples book you?',null,null,4),
('decor_lighting','weather_proofing','Weather-proof setups (rain/wind)',null,'boolean','public_filter',null,null,null,null,2,4,true,'Can you provide rain/wind-proof setups?',null,null,5),
('decor_lighting','generator_power','Provides own generator / power',null,'boolean','public_display',null,null,null,null,3,null,true,'Can you power outdoor setups?',null,null,6),
('decor_lighting','max_event_size','Largest event you can style (guests)',null,'number','public_display',null,'guests',null,null,3,null,false,'Biggest wedding you handle?',null,null,7),
('decor_lighting','decor_price_from','Starting price',null,'currency','public_filter',null,null,null,null,1,5,true,'Starting price?',null,array['weddingwire-us','weddingbazaar']::text[],8),
('decor_lighting','decor_regions','Installs in',null,'multi_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,1,6,true,'Where do you install?',null,null,9),
('stationery_favours','stationery_products','Products',null,'multi_select','public_filter','[{"value": "invitations", "label": "Invitations"}, {"value": "save_the_dates", "label": "Save the dates"}, {"value": "menus", "label": "Menus"}, {"value": "signage", "label": "Signage"}, {"value": "place_cards", "label": "Place cards"}, {"value": "welcome_bags", "label": "Welcome bags"}, {"value": "favours_gifts", "label": "Favours / gifts"}, {"value": "guest_books", "label": "Guest books"}, {"value": "wax_seals", "label": "Wax seals"}, {"value": "digital_invites", "label": "Digital invites"}]'::jsonb,null,null,null,1,1,false,'What do you make?',null,array['weddingwire-us (Invitations Services)','theknot (Favors & gifts, Invitations)']::text[],1),
('stationery_favours','print_techniques','Techniques',null,'multi_select','public_filter','[{"value": "letterpress", "label": "Letterpress"}, {"value": "foil", "label": "Foil"}, {"value": "engraving", "label": "Engraving"}, {"value": "embossed", "label": "Embossed"}, {"value": "digital_print", "label": "Digital print"}, {"value": "calligraphy", "label": "Calligraphy"}, {"value": "hand_painted", "label": "Hand-painted"}]'::jsonb,null,null,null,2,2,false,'Which techniques do you offer?',null,array['weddingwire-us (Letterpress, Engraving, Embossed, Calligraphy, Assembly...)']::text[],2),
('stationery_favours','print_languages','Languages printed',null,'multi_select','public_filter','[{"value": "english", "label": "English"}, {"value": "vietnamese", "label": "Vietnamese"}, {"value": "bilingual_english_vietnamese", "label": "Bilingual English + Vietnamese"}, {"value": "other", "label": "Other"}]'::jsonb,null,null,null,1,3,true,'Which languages can you print or design in?',null,null,3),
('stationery_favours','ships_internationally','Ships to Australia / overseas',null,'boolean','public_filter',null,null,null,null,1,4,true,'Can you ship to Australia or other countries?',null,null,4),
('stationery_favours','favour_types','Favour ideas',null,'multi_select','public_display','[{"value": "vietnamese_coffee", "label": "Vietnamese coffee"}, {"value": "tea", "label": "Tea"}, {"value": "lacquerware", "label": "Lacquerware"}, {"value": "ceramics", "label": "Ceramics"}, {"value": "silk", "label": "Silk"}, {"value": "lanterns", "label": "Lanterns"}, {"value": "local_sweets", "label": "Local sweets"}, {"value": "custom_handmade", "label": "Custom handmade"}]'::jsonb,null,null,null,3,null,true,'Which favour items do you offer?',null,null,5),
('stationery_favours','min_order_qty','Minimum order quantity',null,'number','public_display',null,null,null,null,2,null,false,'What is your minimum order?',null,null,6),
('stationery_favours','stationery_lead_days','Lead time (days)',null,'number','public_filter',null,'days',null,null,2,5,false,'How many days to produce?',null,null,7),
('stationery_favours','stationery_price_from','Price per piece from',null,'currency','public_display',null,null,null,null,2,null,false,'Price per piece?',null,null,8),
('entertainment_extras','extras_type','Type',null,'multi_select','public_filter','[{"value": "photo_booth", "label": "Photo booth"}, {"value": "360_booth", "label": "360 booth"}, {"value": "fireworks_cold_sparks", "label": "Fireworks / cold sparks"}, {"value": "lanterns", "label": "Lanterns"}, {"value": "fire_show", "label": "Fire show"}, {"value": "cultural_performers_lion_dance_traditional", "label": "Cultural performers (lion dance, traditional)"}, {"value": "kids_entertainer", "label": "Kids entertainer"}, {"value": "magic_comedy", "label": "Magic / comedy"}]'::jsonb,null,null,null,1,1,false,'What do you offer?',null,array['weddingwire-us (photo booths)','weddingwire-in (Entertainment)']::text[],1),
('entertainment_extras','extras_permits','Local permits handled',null,'boolean','public_filter',null,null,null,null,2,2,true,'Do you arrange any local permits needed (fireworks, lanterns, noise)?',null,null,2),
('entertainment_extras','extras_regions','Operates in',null,'multi_select','public_filter','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,1,3,true,'Where do you operate?',null,null,3),
('entertainment_extras','extras_price_from','Starting price',null,'currency','public_filter',null,null,null,null,1,4,true,'Starting price?',null,array['weddingwire-us (price bands)']::text[],4),
('entertainment_extras','prints_included','Prints / digital sharing included (booths)',null,'boolean','public_display',null,null,null,null,3,null,false,'Do booth packages include prints or instant sharing?',null,null,5),
('legal_registration','legal_services','Services',null,'multi_select','public_filter','[{"value": "marriage_registration_assistance", "label": "Marriage registration assistance"}, {"value": "certified_translation", "label": "Certified translation"}, {"value": "notarisation", "label": "Notarisation"}, {"value": "consular_legalisation_support", "label": "Consular legalisation support"}, {"value": "visa_assistance", "label": "Visa assistance"}, {"value": "ceremony_certificate_copies", "label": "Ceremony certificate copies"}]'::jsonb,null,null,null,1,1,true,'Which services do you provide for foreign couples?',null,array['gap']::text[],1),
('legal_registration','legal_jurisdictions','Provinces / authorities you work with',null,'multi_select','public_display','[{"value": "ho-chi-minh-city", "label": "Ho Chi Minh City"}, {"value": "hanoi", "label": "Hanoi"}, {"value": "da-nang", "label": "Da Nang"}, {"value": "hoi-an", "label": "Hoi An"}, {"value": "nha-trang", "label": "Nha Trang"}, {"value": "phu-quoc", "label": "Phu Quoc"}, {"value": "da-lat", "label": "Da Lat"}, {"value": "hue", "label": "Hue"}, {"value": "mui-ne", "label": "Mui Ne / Phan Thiet"}, {"value": "ho-tram", "label": "Ho Tram / Vung Tau"}, {"value": "quy-nhon", "label": "Quy Nhon"}, {"value": "ha-long-bay", "label": "Ha Long Bay"}, {"value": "ninh-binh", "label": "Ninh Binh"}, {"value": "cam-ranh", "label": "Cam Ranh"}, {"value": "sapa", "label": "Sapa"}, {"value": "con-dao", "label": "Con Dao"}, {"value": "nationwide", "label": "Nationwide (will travel anywhere)"}]'::jsonb,null,null,null,2,null,true,'Which provinces do you work in?',null,null,2),
('legal_registration','processing_days','Typical processing time (days)',null,'range','public_display',null,'days',0,null,2,null,true,'Typical processing time range?',null,null,3),
('legal_registration','legal_fixed_fee','Fixed fee from',null,'currency','public_display',null,null,null,null,2,null,false,'Starting fee?',null,null,4),
('legal_registration','legal_disclaimer_ack','Acknowledges vendor-stated, not legal advice',null,'boolean','intake_only',null,null,null,null,1,null,true,'Do you agree your listing will say couples must confirm requirements with official authorities?',null,null,5)
on conflict (scope,field_key) do update set label=excluded.label,label_vi=excluded.label_vi,field_type=excluded.field_type,exposure=excluded.exposure,options=excluded.options,unit=excluded.unit,min_value=excluded.min_value,max_value=excluded.max_value,tier=excluded.tier,filter_priority=excluded.filter_priority,vietnam_specific=excluded.vietnam_specific,intake_question=excluded.intake_question,help_text=excluded.help_text,evidence=excluded.evidence,sort_order=excluded.sort_order;


-- ---------------------------------------------------------------- backfill category_key (actual DB category names, 12 Dec 2026)
update public.vendors v set category_key = m.key from (values
  ('Photographers','photographers'),
  ('Wedding planners','planners'),
  ('Bridal wear, suits & ao dai','dresses_tailors'),
  ('Florists & decorators','florists'),
  ('Hair & makeup artists','hair_makeup'),
  ('Videographers','videographers'),
  ('Transport','transport'),
  ('Photo booths','entertainment_extras'),
  ('Caterers','catering'),
  ('Live music, bands & DJs','music'),
  ('Stationery & invitations','stationery_favours'),
  ('Venues (non-hotel)','venues'),
  ('Lighting, sound & equipment hire','decor_lighting'),
  ('MCs','celebrants_mcs'),
  ('Cake makers','cakes'),
  ('Legal & marriage registration services','legal_registration'),
  ('Fireworks, lanterns & entertainment','entertainment_extras'),
  ('Celebrants','celebrants_mcs')
) as m(category, key) where v.category = m.category and v.category_key is null;

-- seed cities_served / english_level / preferred_channels from researched data where empty
update public.vendors set cities_served = array[city] where cities_served is null and city is not null;
update public.vendors set english_level = case when english_speaking then 'english_ok' else 'unknown' end where english_level is null;
update public.vendors set preferred_channels = array_remove(array[
    case when email is not null and email <> '' then 'email' end,
    case when whatsapp is not null and whatsapp <> '' then 'whatsapp' end,
    case when instagram is not null and instagram <> '' then 'instagram' end,
    case when facebook is not null and facebook <> '' then 'facebook' end,
    case when phone is not null and phone <> '' then 'phone' end], null)
  where preferred_channels is null;

commit;
