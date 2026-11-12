import { ArrowRight, ChevronLeft } from 'lucide-react'

export const TERMS_OF_USE_VERSION = '2026-11-12-v1'

export default function TermsOfUseScreen({ onBack, onAccept }) {
  const returnLabel = onAccept ? 'Back to sign up' : 'Back to sign in'

  return (
    <div className="auth-page terms-page">
      <header className="terms-page-header">
        <a href="#terms-of-use" className="auth-brand" aria-label="PalDo Terms of Use">
          <span className="auth-brand-mark"><img src="/paldo-koala.png" alt="" /></span>
          <span className="terms-page-brand-name">PalDo</span>
        </a>
        <button type="button" className="terms-back-button" onClick={onBack}>
          <ChevronLeft size={16} aria-hidden="true" />
          {returnLabel}
        </button>
      </header>

      <main className="terms-page-main">
        <article className="terms-document" id="terms-of-use">
          <div className="auth-geometric-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <header className="terms-document-header">
            <p className="terms-document-eyebrow">PALDO · TERMS OF USE</p>
            <h1>Terms of Use</h1>
            <p className="terms-document-intro">Please review the terms that apply when you use PalDo.</p>
            <p>Effective November 12, 2026 <span aria-hidden="true">·</span> Version {TERMS_OF_USE_VERSION}</p>
          </header>

          <div className="terms-document-sections">
            <section className="terms-document-section">
              <h2>1. Your account</h2>
              <p>Keep your sign-in credentials private and provide accurate account information. You are responsible for activity under your account. PalDo limits access to account data to its owner.</p>
            </section>
            <section className="terms-document-section">
              <h2>2. Materials you upload</h2>
              <p>Upload only materials you own or have permission to use. You keep your rights to those materials and allow PalDo to store and process them only to provide study features such as summaries, flashcards, quizzes, and explanations.</p>
            </section>
            <section className="terms-document-section">
              <h2>3. AI-generated study content</h2>
              <p>Uploaded materials and prompts may be processed by PalDo and third-party AI services, including Google Gemini, to provide study features. Generated explanations and answers can be incomplete or inaccurate. Check them against your source material and your instructor’s guidance.</p>
            </section>
            <section className="terms-document-section">
              <h2>4. Acceptable use</h2>
              <p>Do not use PalDo unlawfully, upload content you are not allowed to share, attempt to access another person’s account or data, or interfere with the service or its security.</p>
            </section>
            <section className="terms-document-section">
              <h2>5. Service changes</h2>
              <p>PalDo’s features may change or become temporarily unavailable. When these terms are updated, the version and time you accept are recorded with your account.</p>
            </section>
          </div>

          <aside className="terms-document-note">
            <strong>Draft for review</strong>
            <p>This starter draft is not legal advice. Add a Privacy Notice and have these terms reviewed for your jurisdiction before launch.</p>
          </aside>

          <footer className="terms-document-actions">
            <button type="button" className="terms-back-button" onClick={onBack}>
              <ChevronLeft size={16} aria-hidden="true" />
              {returnLabel}
            </button>
            {onAccept && (
              <button type="button" className="auth-submit-button" onClick={onAccept}>
                I agree and return to sign up
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </footer>
        </article>
      </main>
    </div>
  )
}
