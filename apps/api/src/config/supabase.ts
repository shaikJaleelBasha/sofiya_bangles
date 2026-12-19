import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env.js';

let cachedAdminClient: SupabaseClient | null = null;

/**
 * Returns a shared Supabase admin client using the existing backend configuration.
 * Reuses a single HTTP/PostgREST client instance without spawning extra connections.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  if (cachedAdminClient) {
    return cachedAdminClient;
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    return null;
  }

  cachedAdminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        'x-application-name': `${env.SERVICE_NAME}/${env.APP_VERSION}`,
      },
    },
  });

  return cachedAdminClient;
}

/**
 * Creates a request-scoped public client when verifying user credentials or tokens.
 */
export function getSupabaseAnonClient(): SupabaseClient | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return null;
  }

  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
