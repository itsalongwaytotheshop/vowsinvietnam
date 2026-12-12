import type { APIRoute } from 'astro';
import { json, readJsonBody } from '../../lib/api';
import { COUPLE_PROFILE_COLUMNS, parseBrief } from '../../lib/couple';
import { isSameOriginPost } from '../../lib/http.mjs';

export const prerender = false;

/** Uses the member's own session (anon key + verified JWT), so RLS limits every read and write to their row. */
export const GET: APIRoute = async ({ locals }) => {
  const { supabase, user } = locals;
  if (!supabase || !user) return json({ ok: false, error: 'sign-in-required' }, 401);
  const { data, error } = await supabase
    .from('couple_profiles')
    .select(COUPLE_PROFILE_COLUMNS)
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) return json({ ok: false, error: 'unavailable' }, 502);
  return json({ ok: true, brief: data ?? null });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!isSameOriginPost(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const { supabase, user } = locals;
  if (!supabase || !user) return json({ ok: false, error: 'Please sign in again.' }, 401);

  const body = await readJsonBody(request, 30_000);
  if (!body.ok) return json({ ok: false, error: 'The form could not be read.' }, body.status);
  const parsed = parseBrief(body.value);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 422);

  const row = { ...parsed.row, user_id: user.id, contact_email: parsed.row.contact_email ?? user.email ?? null };
  const { data, error } = await supabase
    .from('couple_profiles')
    .upsert(row, { onConflict: 'user_id' })
    .select(COUPLE_PROFILE_COLUMNS)
    .single();
  if (error) {
    console.error('couple brief save failed', error.code);
    return json({ ok: false, error: 'Your brief could not be saved. Please try again.' }, 502);
  }
  return json({ ok: true, brief: data });
};
