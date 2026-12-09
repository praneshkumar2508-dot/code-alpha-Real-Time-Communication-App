import { createClient } from '@supabase/supabase-js';
import { env, getCapabilityStatus } from './env.js';

let adminClient = null;
let publicClient = null;

/**
 * Returns the backend-only Supabase service-role client.
 * Never expose this client or its key to the frontend.
 */
export function getSupabaseAdmin() {
  const { supabaseConfigured } = getCapabilityStatus();
  if (!supabaseConfigured) {
    return null;
  }
  if (!adminClient) {
    adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
  }
  return adminClient;
}

/**
 * Returns a Supabase anon client for auth flows (without persisting sessions).
 */
export function getSupabasePublic() {
  const { supabaseConfigured } = getCapabilityStatus();
  if (!supabaseConfigured) {
    return null;
  }
  if (!publicClient) {
    publicClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
  }
  return publicClient;
}

/**
 * Creates a user-scoped Supabase client using the caller's bearer JWT
 * so PostgreSQL Row Level Security policies are enforced when desired.
 */
export function createUserSupabaseClient(accessToken) {
  const { supabaseConfigured } = getCapabilityStatus();
  if (!supabaseConfigured) {
    return null;
  }
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }
  });
}
