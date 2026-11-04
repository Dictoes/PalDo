# Local AI setup

The AI assistant runs during local development through a Vite server endpoint. It does not require Vercel or a deployed Supabase Edge Function.

1. Copy `.env.example` to `.env.local`.
2. Set `PALDO_GEMINI_API_KEY` to your own Gemini API key. Optionally set `PALDO_GEMINI_MODEL`.
3. Run `npm run dev` and open the localhost URL printed by Vite.
4. Import a PDF with selectable text and use **AI PalDo Assistant** in its reader.

The key is read by the development server and is not exposed as a `VITE_` browser variable. Never commit `.env.local`. PDF text selected for generation is sent to Google's Gemini API; it is not processed offline. The local endpoint only accepts requests from the same computer.

Local AI generations and study materials are saved in this browser's PalDo workspace. To use cloud accounts or hosted AI later, configure a separate PalDo Supabase project and its Edge Function secrets as described in [SUPABASE.md](SUPABASE.md). No Vercel deployment is required for local development.
