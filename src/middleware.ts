import { defineMiddleware } from 'astro:middleware';
import { isPrivatePath, isProtectedPath, isTermsAcceptPath } from './lib/private-routes.mjs';
import { safeNext } from './lib/http.mjs';
import { createSupabaseServerClient, publicSupabaseEnv } from './lib/supabase';
import { TERMS_ACCEPT_PATH, TERMS_VERSION } from './lib/terms';

function applyPrivateHeaders(response: Response, extra?: Record<string, string>) {
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Pragma', 'no-cache');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Vary', 'Cookie');
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (!response.headers.has(key)) response.headers.set(key, value);
    }
  }
  return response;
}

async function hasAcceptedCurrentTerms(
  supabase: NonNullable<App.Locals['supabase']>,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('terms_acceptances')
    .select('id')
    .eq('user_id', userId)
    .eq('terms_version', TERMS_VERSION)
    .limit(1);
  if (error) {
    console.error('terms acceptance lookup failed');
    return false;
  }
  return (data?.length ?? 0) > 0;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, search } = context.url;

  if (!isPrivatePath(pathname)) {
    return next();
  }

  if (context.isPrerendered) {
    throw new Error(
      `${pathname} is private and must not be prerendered. Add export const prerender = false.`,
    );
  }

  const cacheHeaders: Record<string, string> = {};
  const { url, key } = publicSupabaseEnv();
  if (!url || !key) {
    context.locals.supabase = null;
    context.locals.user = null;
    const response = await next();
    return applyPrivateHeaders(response);
  }

  const supabase = createSupabaseServerClient(context.request, context.cookies, (headers) => {
    Object.assign(cacheHeaders, headers);
  });
  context.locals.supabase = supabase;

  const { data, error } = await supabase.auth.getUser();
  const user = error ? null : (data.user ?? null);
  context.locals.user = user;

  if (isProtectedPath(pathname) && !user) {
    const nextPath = `${pathname}${search}`;
    return applyPrivateHeaders(
      context.redirect(`/login?next=${encodeURIComponent(nextPath)}`),
      cacheHeaders,
    );
  }

  if (user && isProtectedPath(pathname) && !isTermsAcceptPath(pathname)) {
    const accepted = await hasAcceptedCurrentTerms(supabase, user.id);
    if (!accepted) {
      const nextPath = `${pathname}${search}`;
      return applyPrivateHeaders(
        context.redirect(`${TERMS_ACCEPT_PATH}?next=${encodeURIComponent(safeNext(nextPath))}`),
        cacheHeaders,
      );
    }
  }

  const response = await next();
  return applyPrivateHeaders(response, cacheHeaders);
});
