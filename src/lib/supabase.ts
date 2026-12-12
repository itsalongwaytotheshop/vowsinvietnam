import { createServerClient, parseCookieHeader, type CookieOptions } from '@supabase/ssr';
import type { AstroCookies } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';

export function publicSupabaseEnv(): { url: string; key: string } {
  const url =
    import.meta.env.PUBLIC_SUPABASE_URL ||
    process.env.PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    '';
  const key = import.meta.env.PUBLIC_SUPABASE_ANON_KEY || process.env.PUBLIC_SUPABASE_ANON_KEY || '';
  return { url, key };
}

type AstroCookieSetOptions = NonNullable<Parameters<AstroCookies['set']>[2]>;

function toAstroCookieOptions(options: CookieOptions | undefined): AstroCookieSetOptions {
  const sameSite = options?.sameSite;
  let mappedSameSite: AstroCookieSetOptions['sameSite'];
  if (sameSite === true) mappedSameSite = 'strict';
  else if (sameSite === false || sameSite == null) mappedSameSite = 'lax';
  else mappedSameSite = sameSite;

  const astroOptions: AstroCookieSetOptions = {
    path: options?.path ?? '/',
    sameSite: mappedSameSite,
    secure: options?.secure ?? import.meta.env.PROD,
    // The prerendered header reads this cookie's name. Authorisation still
    // uses getUser() on the server. This matches @supabase/ssr's default.
    httpOnly: options?.httpOnly ?? false,
  };
  if (options?.domain) astroOptions.domain = options.domain;
  if (options?.expires) astroOptions.expires = options.expires;
  if (typeof options?.maxAge === 'number' && options.maxAge > 0) {
    astroOptions.maxAge = options.maxAge;
  }
  return astroOptions;
}

/**
 * Cookie-backed Supabase client for one request. Uses the anon key so RLS
 * applies. Never pass the service role key here.
 */
export function createSupabaseServerClient(
  request: Request,
  cookies: AstroCookies,
  onCacheHeaders?: (headers: Record<string, string>) => void,
): SupabaseClient {
  const { url, key } = publicSupabaseEnv();
  if (!url || !key) {
    throw new Error('Supabase public environment variables are not set.');
  }

  return createServerClient(url, key, {
    cookieOptions: {
      path: '/',
      sameSite: 'lax',
      secure: import.meta.env.PROD,
      httpOnly: false,
    },
    cookies: {
      getAll() {
        return parseCookieHeader(request.headers.get('Cookie') ?? '');
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) {
          const astroOptions = toAstroCookieOptions(options);
          if (!value || options?.maxAge === 0) {
            cookies.delete(name, astroOptions);
            continue;
          }
          cookies.set(name, value, astroOptions);
        }
        if (headers && onCacheHeaders) onCacheHeaders(headers);
      },
    },
  });
}
