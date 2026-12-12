import type { APIRoute } from 'astro';
import type { EmailOtpType } from '@supabase/supabase-js';
import { safeNext } from '../../lib/http.mjs';

export const prerender = false;

const OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

export const GET: APIRoute = async ({ url, locals, redirect }) => {
  const next = safeNext(url.searchParams.get('next'), '/auth/reset');
  if (!locals.supabase) {
    return redirect('/login?error=link');
  }
  if (url.searchParams.get('error')) {
    return redirect('/login?error=link');
  }

  const code = url.searchParams.get('code');
  if (code) {
    const flowId = url.searchParams.get('sb_flow_id') ?? undefined;
    const { error } = await locals.supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined,
    );
    if (error) return redirect('/login?error=link');
    return redirect(next);
  }

  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');
  if (tokenHash && type && OTP_TYPES.has(type as EmailOtpType)) {
    const { error } = await locals.supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    if (error) return redirect('/login?error=link');
    return redirect(next);
  }

  return redirect('/login?error=link');
};
