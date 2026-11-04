export function resolveSupabaseConfig(env = {}) {
  const url = env.VITE_PALDO_SUPABASE_URL?.trim() || '';
  const key = env.VITE_PALDO_SUPABASE_ANON_KEY?.trim() || '';
  if (key.startsWith('sb_secret_')) throw new Error('Use a Supabase publishable key in the frontend.');
  if (Boolean(url) !== Boolean(key)) {
    throw new Error('Set both VITE_PALDO_SUPABASE_URL and VITE_PALDO_SUPABASE_ANON_KEY, or leave both empty for local-only mode.');
  }
  return { url, key };
}
