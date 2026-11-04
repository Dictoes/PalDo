# Local AI setup

PalDo has two separate AI features during local development. Neither requires Vercel deployment.

## Generate flashcards, quizzes, and summaries

1. Copy `.env.example` to `.env.local`.
2. Set `PALDO_GEMINI_API_KEY` to your Gemini API key. Optionally set `PALDO_GEMINI_MODEL`.
3. Run `npm run dev` and open the localhost URL printed by Vite.
4. Import a PDF with selectable text and use **AI PalDo Assistant** in its reader.

The key is read by the development server and is not exposed to browser code. Never commit `.env.local`. PDF text selected for generation is sent directly to Google's Gemini API; it is not processed offline. The local endpoint only accepts requests from this computer. Generated materials are saved in PalDo's local workspace.

## Ask questions using Herin AI

Herin's existing authenticated AI endpoint can answer questions about the open PDF without uploading or saving the PDF in Herin's study library. To enable it, set `VITE_HERIN_SUPABASE_URL` and `VITE_HERIN_SUPABASE_ANON_KEY` to Herin's public Supabase URL and publishable key, then restart `npm run dev`. These are public client configuration values, not Gemini or service-role secrets. The Herin Q&A client is used only for Herin sign-in and its AI function; PalDo workspace data remains in PalDo's configured local or separate PalDo storage.

Sign in to Q&A with an existing Herin account. PalDo sends your question, recent in-tab chat, and up to 20,000 characters from the beginning of the PDF or selected topic to Herin's AI endpoint, which calls Gemini. The Q&A endpoint does not save generated answers to Herin's study library; the open chat is not persisted by PalDo. Choose a page-range topic to focus the supplied text. You can keep Q&A disabled by leaving both `VITE_HERIN_*` values empty.

Flashcard, quiz, and summary generation is a separate local feature and still requires `PALDO_GEMINI_API_KEY`. To use a separate PalDo cloud backend, see [SUPABASE.md](SUPABASE.md).
