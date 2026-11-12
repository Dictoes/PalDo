# PalDo Supabase integration

The React app uses Supabase Auth, Postgres with RLS, private Storage, and Edge Functions. It does not use the Spring Boot API. The Gemini API key and Supabase service-role key are only used by Edge Functions.
The PalDo chat assistant uses the same server-side Gemini key and model as study generation. Chat messages are kept in the browser session and are not saved to the database.

## Configure the frontend

1. Copy `paldo-frontend/.env.example` to `paldo-frontend/.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the Supabase project's API settings.
3. Restart the Vite server after changing environment variables.

Only the Supabase publishable key belongs in frontend environment variables. Never add the service-role key or Gemini API key to a `VITE_` variable.

## Apply the database migration

Use the Supabase CLI from the project root:

```powershell
supabase login
supabase link --project-ref <project-ref>
supabase db push
```

The migration creates the core PalDo tables, enables RLS, restricts student rows to their owner, creates the private `student-pdfs` bucket, and moves quiz answer keys out of client-readable question rows. Review the migration against any SQL already applied in the Dashboard before pushing it to the production project.

The follow-up migration `202611120002_quiz_types_and_profile_sync.sql` adds the question type and written-answer fields, secure grading for identification/enumeration, and profile metadata synchronization. It is additive to the already-applied core migration. Apply it after the first migration is recorded:

```powershell
npx.cmd supabase db push --remote=<project-ref>
```

Generated quizzes support 10–30 questions with multiple choice, identification, enumeration, and true/false formats. Written-answer grading is performed server-side; the browser never receives accepted answers.

## Configure and deploy Edge Functions

Set secrets through the Supabase CLI. Run this in PowerShell, replacing the values locally; do not commit them:

```powershell
npx.cmd supabase secrets set GEMINI_API_KEY="<Gemini key>" GEMINI_MODEL="gemini-3.5-flash-lite" PALDO_APP_ORIGIN="http://localhost:5173"
```

The Supabase runtime provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not copy the service-role key into the frontend.

Deploy each function:

```powershell
npx.cmd supabase functions deploy process-material --remote=<project-ref>
npx.cmd supabase functions deploy generate-study-pack --remote=<project-ref>
npx.cmd supabase functions deploy paldo-assistant --remote=<project-ref>
npx.cmd supabase functions deploy start-quiz --remote=<project-ref>
npx.cmd supabase functions deploy submit-quiz --remote=<project-ref>
npx.cmd supabase functions deploy recommendation-action --remote=<project-ref>
npx.cmd supabase functions deploy review-incorrect-answers --remote=<project-ref>
```

`process-material` extracts selectable PDF text page-by-page. Scanned/image-only PDFs need OCR and are rejected with an explicit processing status. The upload is retained if processing fails so it can be retried after resolving the cause.
The frontend opens PDFs through owner-scoped, one-hour signed Storage URLs. Password reset returns to the app to set a new password; add each environment's app URL to Supabase Auth's allowed redirect URLs.
The study-pack function supports independent summary-only and flashcard-only generation as well as a complete pack with a quiz. It retries one transient Gemini server error once. If Gemini remains overloaded, PalDo shows a retry message; wait briefly and try again.

## Verify before production use

1. Register two test accounts.
2. Upload a small, text-based PDF as account A and verify its `materials` row, Storage object, pages, and chunks.
3. Sign in as account B; verify A's material is absent, its Storage path cannot be downloaded, and direct row reads by ID return no row.
4. Open an uploaded PDF and verify the private signed URL works only for its owner.
5. Generate a study pack with 10, 20, and 30 questions and with each question type; verify page citations correspond to extracted pages.
6. Start and submit each quiz type; verify the browser never receives `quiz_answer_keys` or accepted written answers and only the owner can read attempts, mastery, recommendations, and review data.
7. Update the profile name, send a password reset email, and verify the learning difficulty and theme preferences persist.
8. Rotate any credentials that were previously pasted into chat before production use.
