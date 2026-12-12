import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from './server-env';

/**
 * Service-role Supabase client. Server routes only. It bypasses RLS, so every
 * caller must check the token or the signed-in user first and must select
 * explicit columns. Never select vendors.source_urls or vendors.source_notes.
 */
export function createServiceClient(): SupabaseClient | null {
  const url = serverEnv('SUPABASE_URL') || serverEnv('PUBLIC_SUPABASE_URL');
  const key = serverEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
