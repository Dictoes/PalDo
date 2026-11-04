import { createClient } from '@supabase/supabase-js';

const env = import.meta.env || {};
const url = env.VITE_HERIN_SUPABASE_URL?.trim() || '';
const key = env.VITE_HERIN_SUPABASE_ANON_KEY?.trim() || '';

let configError = '';
if (Boolean(url) !== Boolean(key)) {
  configError = 'Set both Herin Supabase URL and publishable key to enable Herin AI Q&A.';
} else if (key.startsWith('sb_secret_')) {
  configError = 'Herin AI Q&A requires a publishable Supabase key, not a secret key.';
} else if (url) {
  try {
    if (new URL(url).protocol !== 'https:') configError = 'Herin Supabase URL must use HTTPS.';
  } catch {
    configError = 'Herin Supabase URL is invalid.';
  }
}

export const herinAIConfigError = configError;
export const herinAI = url && key && !configError
  ? createClient(url, key, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storageKey: 'paldo-herin-ai-auth',
    },
  })
  : null;
