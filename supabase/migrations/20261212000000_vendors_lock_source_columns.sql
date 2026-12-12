-- Lock down internal provenance columns on public.vendors for members.
-- PR #3 (/directory) only selects the 29 columns below (src/lib/vendors.ts PUBLIC_VENDOR_COLUMNS).
revoke select on table public.vendors from authenticated;
grant select (id, name, slug, category, subcategory, city, region, province, country, description, services, languages, english_speaking, price_tier, price_notes, website, email, phone, whatsapp, instagram, facebook, address, lat, lng, verified, last_checked, tags, created_at, updated_at) on public.vendors to authenticated;
