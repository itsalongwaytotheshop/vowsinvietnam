import type { APIRoute } from 'astro';
import { clientKey, json, rateLimiter, readJsonBody } from '../../../lib/api';
import { lookupClaim, parseClaimSubmission } from '../../../lib/claim';
import { isSameOriginPost } from '../../../lib/http.mjs';
import { createServiceClient } from '../../../lib/supabase-admin';
import { langFromRequest } from '../../../lib/i18n/lang';
import { msg } from '../../../lib/i18n/claim-ui';
import { notifyVendorSignup } from '../../../lib/vendor-signup-webhook';
import { isTestVendorSlug } from '../../../lib/test-vendors';

export const prerender = false;

const lookupLimit = rateLimiter(10 * 60 * 1000, 60);
const submitLimit = rateLimiter(10 * 60 * 1000, 10);

const STATE_STATUS = { invalid: 404, expired: 410, used: 409, unavailable: 503 } as const;

export const GET: APIRoute = async ({ params, request, clientAddress }) => {
  if (!lookupLimit(clientKey(request, () => clientAddress))) return json({ ok: false, error: 'rate-limit' }, 429);
  const admin = createServiceClient();
  if (!admin) return json({ ok: false, state: 'unavailable' }, 503);

  const claim = await lookupClaim(admin, params.token ?? '', { markOpened: true, withSchema: true });
  if (claim.state !== 'ok' || !claim.vendor) {
    return json({ ok: false, state: claim.state }, STATE_STATUS[claim.state as keyof typeof STATE_STATUS] ?? 404);
  }
  const vendor = claim.vendor;
  const categoryKey = vendor.category_key;
  return json({
    ok: true,
    state: 'ok',
    vendor: {
      id: vendor.id,
      name: vendor.name,
      category: vendor.category,
      category_key: vendor.category_key,
      city: vendor.city,
      region: vendor.region,
      province: vendor.province,
      description: vendor.description,
      website: vendor.website,
      email: vendor.email,
      phone: vendor.phone,
      whatsapp: vendor.whatsapp,
      instagram: vendor.instagram,
      facebook: vendor.facebook,
      zalo: vendor.zalo,
      cities_served: vendor.cities_served,
      claim_status: vendor.claim_status,
      attributes: vendor.attributes ?? {},
    },
    categories: claim.categories,
    attribute_defs: claim.defs.filter((def) => def.scope === 'common' || def.scope === categoryKey),
  });
};

export const POST: APIRoute = async ({ params, request, clientAddress }) => {
  if (!isSameOriginPost(request)) return json({ ok: false, error: 'forbidden' }, 403);
  // Error text follows the vendor's language: the cookie until the body has been read.
  let lang = langFromRequest(null, request.headers.get('cookie'));
  if (!submitLimit(clientKey(request, () => clientAddress))) {
    return json({ ok: false, error: msg(lang, 'errRate') }, 429);
  }
  const admin = createServiceClient();
  if (!admin) return json({ ok: false, state: 'unavailable', error: msg(lang, 'errUnavailable') }, 503);

  const body = await readJsonBody(request, 80_000);
  if (!body.ok) return json({ ok: false, error: msg(lang, 'errUnreadable') }, body.status);
  lang = langFromRequest((body.value as { lang?: unknown } | null)?.lang, request.headers.get('cookie'));

  const claim = await lookupClaim(admin, params.token ?? '', { withSchema: true });
  if (claim.state !== 'ok' || !claim.vendor || !claim.tokenId) {
    return json({ ok: false, state: claim.state }, STATE_STATUS[claim.state as keyof typeof STATE_STATUS] ?? 404);
  }

  const parsed = parseClaimSubmission(body.value, claim.vendor, claim.categories, claim.defs, lang);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 422);
  const submission = parsed.value;

  // Same check the vendor_submissions trigger runs, so we can show a friendly message first.
  const check = await admin.rpc('validate_vendor_attributes', {
    p_category: submission.categoryKey,
    p_attrs: submission.attributes,
  });
  if (check.error) {
    console.error('validate_vendor_attributes failed');
    return json({ ok: false, error: msg(lang, 'errCheck') }, 502);
  }
  if (typeof check.data === 'string' && check.data) {
    return json({ ok: false, error: msg(lang, 'errCheckAnswers', { detail: check.data }) }, 422);
  }

  // Consume the token first, conditionally, so a double submit cannot create two submissions.
  const consumedAt = new Date().toISOString();
  const consumed = await admin
    .from('vendor_claim_tokens')
    .update({ consumed_at: consumedAt })
    .eq('id', claim.tokenId)
    .is('consumed_at', null)
    .is('revoked_at', null)
    .gt('expires_at', consumedAt)
    .select('id');
  if (consumed.error) {
    console.error('claim token consume failed');
    return json({ ok: false, error: msg(lang, 'errGeneric') }, 502);
  }
  if (!consumed.data?.length) return json({ ok: false, state: 'used' }, 409);

  const inserted = await admin
    .from('vendor_submissions')
    .insert({
      vendor_id: claim.vendor.id,
      token_id: claim.tokenId,
      source: 'magic_link_form',
      category_key: submission.categoryKey,
      contact: submission.contact,
      attributes: submission.attributes,
      diff: submission.diff,
      status: 'pending',
    })
    .select('id, created_at')
    .single();
  if (inserted.error) {
    console.error('vendor submission insert failed', inserted.error.code);
    await admin.from('vendor_claim_tokens').update({ consumed_at: null }).eq('id', claim.tokenId);
    return json({ ok: false, error: msg(lang, 'errSave') }, 502);
  }

  // Schema allows unclaimed | invited | claimed | verified. Never downgrade a verified listing.
  const vendorUpdate = await admin
    .from('vendors')
    .update({ claim_status: 'claimed' })
    .eq('id', claim.vendor.id)
    .in('claim_status', ['unclaimed', 'invited']);
  if (vendorUpdate.error) console.error('vendor claim_status update failed');

  const outreachUpdate = await admin
    .from('vendor_outreach_state')
    .update({ state: 'claimed', stop_reason: 'claim_form_submitted', next_action_at: null, updated_at: consumedAt })
    .eq('vendor_id', claim.vendor.id);
  if (outreachUpdate.error) console.error('vendor outreach state update failed');

  // Alert William's sign-up routine. Never blocks or fails the vendor's submission.
  try {
    const submittedName = typeof submission.contact.name === 'string' ? submission.contact.name : null;
    await notifyVendorSignup({
      submission_id: inserted.data.id,
      vendor_id: claim.vendor.id,
      vendor_slug: claim.vendor.slug ?? null,
      vendor_name: submittedName ?? claim.vendor.name,
      category: submission.categoryKey,
      city: claim.vendor.city,
      region: claim.vendor.region,
      submitted_at: inserted.data.created_at ?? consumedAt,
      language: lang,
      is_test: isTestVendorSlug(claim.vendor.slug),
    });
  } catch {
    console.error('vendor signup webhook scheduling failed', inserted.data.id);
  }

  return json({ ok: true, submission_id: inserted.data.id });
};
