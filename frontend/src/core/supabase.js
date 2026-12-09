import { createClient } from '@supabase/supabase-js';
import { getState, setState } from './store.js';

let supabaseClient = null;

export function getApiBaseUrl() {
  return (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
}

export async function loadRuntimeConfig() {
  const baseUrl = getApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/config`);
    if (res.ok) {
      const cfg = await res.json();
      setState({ config: cfg });
      return cfg;
    }
  } catch {
    // Fallback to Vite env if backend is temporarily unreachable
  }

  const fallbackConfig = {
    ...getState().config,
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL || '',
    supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || ''
  };
  setState({ config: fallbackConfig });
  return fallbackConfig;
}

export function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;
  const { config } = getState();
  const url = config.supabaseUrl || import.meta.env.VITE_SUPABASE_URL;
  const key = config.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!url || !key) {
    return null;
  }

  supabaseClient = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'vyra.auth.session'
    }
  });

  return supabaseClient;
}
