-- Server routes use the service role. Tables created by migrations 20261212010000-20261212030000 were
-- created when default privileges gave service_role only Dxtm (no SELECT/INSERT/UPDATE), so every claim
-- link, enquiry-inbox unread write and brief save failed with 42501 permission denied. Idempotent.
grant select, insert, update, delete on table
  public.vendor_categories, public.vendor_attribute_defs, public.vendor_members, public.vendor_channels,
  public.vendor_claim_tokens, public.vendor_submissions, public.vendor_media, public.vendor_candidates,
  public.vendor_sources, public.outreach_templates, public.outreach_batches, public.vendor_outreach_state,
  public.vendor_outreach_log, public.suppression_list, public.couple_profiles, public.enquiry_threads,
  public.enquiry_messages, public.enquiry_status_events, public.fx_rates
  to service_role;
grant select on table public.vendors_public to service_role;
grant execute on function public.approve_vendor_submission(uuid, uuid) to service_role;
grant execute on function public.validate_vendor_attributes(text, jsonb) to service_role;
