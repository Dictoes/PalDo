# PalDo

A standalone React/Vite student workspace with local PDFs, notes, highlights, study generation, classes, assignments, reminders, and saved themes. Local-only mode is the default. Herin's backend is used only if you explicitly enable its sign-in-protected AI Q&A feature; PalDo workspace data is not synced to Herin.

## Run

Use Node.js 20.19+ or a newer supported LTS version. Copy `.env.example` to `.env.local`. To generate flashcards, quizzes, or summaries, add your own Gemini API key to `PALDO_GEMINI_API_KEY`. Keep it server-side: do not prefix it with `VITE_` and never commit `.env.local`. For the optional Herin Q&A feature, configure `VITE_HERIN_SUPABASE_URL` and `VITE_HERIN_SUPABASE_ANON_KEY` as described in [AI_SETUP.md](AI_SETUP.md).

```sh
npm ci
npm run dev
```

The app and PalDo's generation endpoint run on localhost. Generation sends selected PDF text to Google's Gemini API using the server-only local key. Herin Q&A is a separate opt-in feature that requires an existing Herin account and sends your question, recent chat, and up to 20,000 characters from the beginning of the PDF or selected topic through Herin's authenticated endpoint to Gemini. Neither feature works offline. App data otherwise stays in this browser on this computer.

PalDo Supabase is optional. To enable PalDo account sync, use your own PalDo project and the `VITE_PALDO_SUPABASE_URL` and `VITE_PALDO_SUPABASE_ANON_KEY` settings described in [SUPABASE.md](SUPABASE.md). Herin Q&A uses its own separate, explicitly named configuration and never enables Herin storage for PalDo workspace data.

For the offline-capable production website:

```sh
npm run build
npm run preview
```

No hosted deployment is configured. Do not open index.html through file://. The build creates a versioned service worker containing every emitted page bundle, font/CMap resource and PDF worker. Development mode does not register it.

## Highlight and study

Import a PDF, open its reader, select a complete lesson idea, then choose a color. Saving the PDF-page highlight automatically saves its flashcards and questions. Review them in Flashcards and Quiz. Source links open the correct PDF page.

Six colors are available. The toolbar stays above the scrolling PDF on desktop and at the bottom on phones. Edit colors/comments in Highlights. Removing a mark requires confirmation; existing study items retain their source text.

Highlights on PDF pages and in Extracted text both generate automatically. Existing extracted-text highlights can generate cards with the button in the Highlights tab. Import creates a structured editable note without whole-document questions. Refresh extracted notes preserves cards and personal notes. Create clearer outline replaces notes only after confirmation.

Highlight-based quick materials use local English-language rules. The AI PalDo Assistant uses Gemini with the selected PDF's extracted text. Review generated content against its source.

Quiz progress, answers, score and filters survive reopening. Editing the question set resets the session. Flashcards save Again/Hard/Good/Easy ratings and simple next-review intervals.

## Install and offline

On iPhone, use Safari > Share > Add to Home Screen. Serve over HTTPS. The production service worker caches the app, and previously opened PDF files are cached per account. Uploads require a connection. Offline edits are queued on the device and retried when reconnected. Wait for "Saved to Supabase" before clearing browser data.

Without a separately configured PalDo Supabase project, browser storage is the only persistent store and is specific to this computer/browser. JSON export includes study data and preferences, but excludes original PDF bytes.

## Reminders

Reminders default to 15 minutes, use the device time zone and record each occurrence to prevent duplicates after reload. Keep PalDo open. Sleep/background throttling may delay delivery. Permission is requested only when reminders are enabled; in-app reminders still work if permission is denied.

Background notifications require push notification setup. In-app reminders work while PalDo is open. This release removes the uploaded dummy subscription key and simulated server registration. Home-screen installation alone does not enable closed-app notifications.

## Verification

Run npm run build followed by npm test. Tests include generation logic, React/jsdom integration with simulated IndexedDB, real PDF.js extraction, and a service-worker simulation. See VERIFICATION.md for results and device limitations.

Tests and screenshots under tests/historical belong to the uploaded/earlier release and do not verify this revision. Run npm run test:browser against a running preview for the simulated Supabase browser regression suite. Playwright is included; Chrome must be available.
