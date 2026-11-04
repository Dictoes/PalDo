# Local Gemini AI setup

1. Copy `.env.example` to `.env.local`.
2. Set `PALDO_GEMINI_API_KEY` to your Google AI Studio Gemini API key. Optionally set `PALDO_GEMINI_MODEL`.
3. Run `npm run dev` and open the localhost URL printed by Vite. Restart the dev server after changing `.env.local`.
4. Import a PDF with selectable text and use **AI PalDo Assistant** in its reader to ask questions or generate study materials.

The key is read by the development server and is not exposed to browser code. Never commit `.env.local` or put the key in a `VITE_` variable. PDF text and your question are sent directly to Google's Gemini API through the localhost-only development endpoint; they are not processed offline. Q&A chat history stays in the current page and is not saved. Generated flashcards, quizzes, and summaries are saved in PalDo's local workspace.

The local endpoint only accepts requests from PalDo running on this computer and is available during `npm run dev`. The static production build does not include this private-key endpoint; supporting a hosted website requires a separate server-side deployment with the key configured as a secret. Do not expose a Gemini API key in browser code.

Google's free-tier limits and data-use terms apply to the API key. Avoid sending sensitive or confidential PDF content. To use a separate PalDo cloud backend, see [SUPABASE.md](SUPABASE.md).
