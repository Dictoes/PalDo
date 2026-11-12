import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSupabaseConfig } from '../src/lib/supabaseConfig.js';

test('missing or blank PalDo variables select local-only mode',()=>{
  assert.deepEqual(resolveSupabaseConfig(),{url:'',key:''});
  assert.deepEqual(resolveSupabaseConfig({VITE_PALDO_SUPABASE_URL:' ',VITE_PALDO_SUPABASE_ANON_KEY:''}),{url:'',key:''});
});
test('explicit project configuration overrides defaults and rejects secret keys',()=>{
  assert.deepEqual(resolveSupabaseConfig({VITE_PALDO_SUPABASE_URL:' https://example.supabase.co ',VITE_PALDO_SUPABASE_ANON_KEY:' sb_publishable_test '}),{url:'https://example.supabase.co',key:'sb_publishable_test'});
  assert.throws(()=>resolveSupabaseConfig({VITE_PALDO_SUPABASE_ANON_KEY:'sb_secret_invalid'}),/publishable key/);
  assert.throws(()=>resolveSupabaseConfig({VITE_PALDO_SUPABASE_URL:'https://example.supabase.co'}),/Set both/);
});
