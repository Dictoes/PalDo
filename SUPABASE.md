# Optional PalDo Supabase backend

PalDo runs locally without Supabase. In this mode, the workspace is stored in this browser on this computer, and AI generation uses the local Vite development endpoint plus your `PALDO_GEMINI_API_KEY`.

To enable cloud accounts, PDF sharing, or cross-device sync:

1. Create a separate Supabase project for PalDo. Do not reuse Herin's project or credentials.
2. Set `VITE_PALDO_SUPABASE_URL` and `VITE_PALDO_SUPABASE_ANON_KEY` in `.env.local`. Both values must be present; leave both empty for local-only mode. Only a publishable key is allowed in browser configuration.
3. Apply `supabase/setup.sql`, then apply the migrations in order.
4. Deploy the required Edge Functions to that PalDo project and configure each function's server secrets there. For push notifications, set `PUSH_SUBJECT` to your own `mailto:` contact or HTTPS domain, along with `PUSH_PUBLIC_KEY` and `PUSH_PRIVATE_KEY`. Never put service-role keys, Gemini keys, database passwords, or push secrets in a `VITE_` variable.
5. Configure authentication redirects for your own localhost and, only when ready, your PalDo hosting domain.

No Supabase project is linked or deployed by this repository yet. The local AI assistant uses its development server endpoint, so `npm run dev` does not need a deployed Edge Function. See [AI_SETUP.md](AI_SETUP.md) for local Gemini configuration.
