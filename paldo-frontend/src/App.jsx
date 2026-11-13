import { useCallback, useEffect, useMemo, useState } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Moon,
  NotebookPen,
  Pencil,
  Save,
  Sparkles,
  Sun,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { isSupabaseConfigured, requireSupabase } from './lib/supabase'
import PalDoAssistant from './components/PalDoAssistant'
import TermsOfUseScreen, { TERMS_OF_USE_VERSION } from './components/TermsOfUseScreen'
import {
  actOnRecommendation as updateRecommendationStatus,
  deleteQuiz as removeQuiz,
  deleteAccount as removeAccount,
  deleteMaterial as removeMaterial,
  getMaterialStudyContent,
  generateStudyPack,
  getMaterialPdfUrl,
  getProgressOverview,
  listIncorrectAnswers,
  listMaterials,
  listQuizzes,
  listRecommendations,
  startQuiz as createQuizAttempt,
  submitQuiz,
  sendPasswordReset,
  updateAccountPassword,
  updateMaterialTitle,
  updateProfileName,
  uploadMaterial,
} from './services/paldo'
import './App.css'
import './GeometricTheme.css'

const emptyAuthState = { fullName: '', email: '', password: '' }
const QUIZ_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD']
const formattedToday = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
}).format(new Date())

function getPreferredDifficulty(userId) {
  const savedDifficulty = localStorage.getItem(`paldo-difficulty:${userId}`)
  return QUIZ_DIFFICULTIES.includes(savedDifficulty) ? savedDifficulty : 'MEDIUM'
}

function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('paldo-theme') || 'light')
  const [session, setSession] = useState(null)
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured)
  const [authForm, setAuthForm] = useState(emptyAuthState)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [materials, setMaterials] = useState([])
  const [overview, setOverview] = useState({ totalAttempts: 0, averageScore: 0, overallProgress: 0, weakTopics: [], scoreHistory: [], topicMastery: [], studyStreak: 0 })
  const [recommendations, setRecommendations] = useState([])
  const token = session?.access_token
  const authUser = session?.user
  const user = authUser ? {
    id: authUser.id,
    email: authUser.email,
    fullName: authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'Student',
  } : null

  const refreshMaterials = useCallback(async () => {
    if (!token) return
    try {
      setMaterials(await listMaterials())
    } catch (loadError) {
      setError(loadError.message || 'Could not load your materials.')
    }
  }, [token])

  const refreshOverview = useCallback(async () => {
    if (!token) return
    try {
      setOverview(await getProgressOverview())
    } catch (loadError) {
      setError(loadError.message || 'Could not load your progress.')
    }
  }, [token])

  const refreshRecommendations = useCallback(async () => {
    if (!token) return
    try {
      setRecommendations(await listRecommendations())
    } catch (loadError) {
      setError(loadError.message || 'Could not load your recommendations.')
    }
  }, [token])

  useEffect(() => {
    document.body.dataset.theme = theme
    localStorage.setItem('paldo-theme', theme)
  }, [theme])

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined

    let active = true
    const client = requireSupabase()
    const { data: { subscription } } = client.auth.onAuthStateChange((event, nextSession) => {
      if (active) {
        setSession(nextSession)
        if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
        if (!nextSession) {
          setMaterials([])
          setRecommendations([])
          setOverview({ totalAttempts: 0, averageScore: 0, overallProgress: 0, weakTopics: [], scoreHistory: [], topicMastery: [], studyStreak: 0 })
        }
        setAuthReady(true)
      }
    })

    client.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setError(sessionError.message)
      setSession(data.session)
      setAuthReady(true)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!token) return

    let active = true
    Promise.all([listMaterials(), getProgressOverview(), listRecommendations()])
      .then(([nextMaterials, nextOverview, nextRecommendations]) => {
        if (!active) return
        setMaterials(nextMaterials)
        setOverview(nextOverview)
        setRecommendations(nextRecommendations)
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Could not load your PalDo data.')
      })

    return () => {
      active = false
    }
  }, [token])

  const handleInputChange = (event) => {
    const { name, value } = event.target
    setAuthForm((current) => ({ ...current, [name]: value }))
    setError('')
    setNotice('')
  }

  const handleSubmit = async (event, mode, termsAccepted = false) => {
    event.preventDefault()
    if (mode === 'register' && !termsAccepted) {
      setError('Accept the Terms of Use before creating an account.')
      return
    }

    setIsSubmitting(true)
    setError('')
    setNotice('')

    const payload = mode === 'register'
      ? { full_name: authForm.fullName, email: authForm.email, password: authForm.password }
      : { email: authForm.email, password: authForm.password }

    try {
      const client = requireSupabase()
      const { data, error: authError } = mode === 'login'
        ? await client.auth.signInWithPassword(payload)
        : await client.auth.signUp({
          email: payload.email,
          password: payload.password,
          options: {
            data: {
              full_name: payload.full_name,
              paldo_terms_accepted: true,
              paldo_terms_version: TERMS_OF_USE_VERSION,
            },
          },
        })
      if (authError) throw authError

      if (data.session) {
        setSession(data.session)
        setAuthForm(emptyAuthState)
      } else {
        setError('Account created. Check your email to confirm it, then sign in.')
      }
    } catch (loginError) {
      setError(loginError.message || 'Unable to authenticate this user.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleForgotPassword = async () => {
    if (!authForm.email.trim()) {
      setError('Enter your email address first.')
      return
    }

    setIsSubmitting(true)
    setError('')
    setNotice('')
    try {
      await sendPasswordReset(authForm.email.trim())
      setNotice('Password reset instructions were sent to your email.')
    } catch (resetError) {
      setError(resetError.message || 'Could not send the password reset email.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const logout = async () => {
    try {
      const { error: signOutError } = await requireSupabase().auth.signOut()
      if (signOutError) setError(signOutError.message)
    } catch (signOutError) {
      setError(signOutError.message || 'Could not sign out. Please try again.')
    }
  }

  const deleteAccount = async () => {
    const result = await removeAccount()
    const { error: signOutError } = await requireSupabase().auth.signOut({ scope: 'local' })
    setSession(null)
    setError(signOutError
      ? 'Your account was deleted, but this browser could not clear the saved sign-in session. Refresh the page before signing in again.'
      : '')
    setNotice(result.storageCleanupWarning
      ? 'Your account was permanently deleted, but some uploaded files could not be removed. Please contact support.'
      : 'Your account and associated learning data were permanently deleted.')
  }

  const dashboardStats = useMemo(() => [
    { label: 'Materials', value: materials.length, detail: 'Uploaded PDFs', icon: FileText },
    { label: 'Quizzes', value: overview.totalAttempts, detail: 'Completed attempts', icon: Trophy },
    { label: 'Avg score', value: `${overview.averageScore}%`, detail: 'Across completed quizzes', icon: Target },
    { label: 'Study streak', value: `${overview.studyStreak || 0} days`, detail: 'Consecutive study days', icon: CheckCircle2 },
  ], [materials.length, overview])

  if (!authReady) {
    return <WorkspaceSkeleton />
  }

  if (!isSupabaseConfigured) {
    return <AuthScreen isSubmitting={false} error="" configError="Supabase is not configured. Copy .env.example to .env.local, set the project URL and publishable key, then restart Vite." />
  }

  if (passwordRecovery) {
    return <PasswordRecoveryScreen onComplete={() => setPasswordRecovery(false)} />
  }

  if (!token || !user) {
    return (
      <AuthScreen
        onSubmit={handleSubmit}
        authForm={authForm}
        onChange={handleInputChange}
        isSubmitting={isSubmitting}
        error={error}
        notice={notice}
        onForgotPassword={handleForgotPassword}
        configError=""
      />
    )
  }

  return (
    <BrowserRouter>
      <AppShell
        theme={theme}
        setTheme={setTheme}
        user={user}
        logout={logout}
        deleteAccount={deleteAccount}
        materials={materials}
        overview={overview}
        recommendations={recommendations}
        dashboardStats={dashboardStats}
        refreshMaterials={refreshMaterials}
        refreshOverview={refreshOverview}
        refreshRecommendations={refreshRecommendations}
        error={error}
        clearError={() => setError('')}
      />
    </BrowserRouter>
  )
}

function WorkspaceSkeleton() {
  const navItems = ['dashboard', 'study', 'materials', 'quiz', 'progress', 'review']
  const stats = ['materials', 'quizzes', 'score', 'streak']
  const activityRows = ['first', 'second', 'third']

  return (
    <div className="workspace-skeleton" role="status" aria-label="Preparing your workspace" aria-busy="true">
      <span className="sr-only">Preparing your workspace</span>
      <div className="workspace-skeleton-layout" aria-hidden="true">
        <aside className="workspace-skeleton-sidebar">
          <span className="workspace-skeleton-block workspace-skeleton-brand" />
          <div className="workspace-skeleton-nav">
            {navItems.map((item) => <span className="workspace-skeleton-block workspace-skeleton-nav-item" key={item} />)}
          </div>
          <span className="workspace-skeleton-block workspace-skeleton-avatar" />
        </aside>

        <main className="workspace-skeleton-main">
          <header className="workspace-skeleton-topbar">
            <div className="workspace-skeleton-heading">
              <span className="workspace-skeleton-block workspace-skeleton-eyebrow" />
              <span className="workspace-skeleton-block workspace-skeleton-title" />
            </div>
            <span className="workspace-skeleton-block workspace-skeleton-avatar" />
          </header>

          <div className="workspace-skeleton-content">
            <section className="workspace-skeleton-hero">
              <div className="workspace-skeleton-hero-copy">
                <span className="workspace-skeleton-block workspace-skeleton-hero-eyebrow" />
                <span className="workspace-skeleton-block workspace-skeleton-hero-title" />
                <span className="workspace-skeleton-block workspace-skeleton-hero-description" />
              </div>
              <div className="workspace-skeleton-block workspace-skeleton-focus" />
            </section>

            <section className="workspace-skeleton-stats">
              {stats.map((stat) => (
                <div className="workspace-skeleton-card workspace-skeleton-stat" key={stat}>
                  <div className="workspace-skeleton-stat-heading">
                    <span className="workspace-skeleton-block workspace-skeleton-stat-label" />
                    <span className="workspace-skeleton-block workspace-skeleton-stat-icon" />
                  </div>
                  <span className="workspace-skeleton-block workspace-skeleton-stat-value" />
                  <span className="workspace-skeleton-block workspace-skeleton-stat-detail" />
                </div>
              ))}
            </section>

            <section className="workspace-skeleton-panels">
              <div className="workspace-skeleton-card workspace-skeleton-chart">
                <div className="workspace-skeleton-panel-heading">
                  <span className="workspace-skeleton-block workspace-skeleton-panel-title" />
                  <span className="workspace-skeleton-block workspace-skeleton-panel-action" />
                </div>
                <div className="workspace-skeleton-chart-area">
                  <span className="workspace-skeleton-chart-line" />
                  <span className="workspace-skeleton-chart-point workspace-skeleton-chart-point-one" />
                  <span className="workspace-skeleton-chart-point workspace-skeleton-chart-point-two" />
                  <span className="workspace-skeleton-chart-point workspace-skeleton-chart-point-three" />
                  <span className="workspace-skeleton-chart-point workspace-skeleton-chart-point-four" />
                </div>
              </div>
              <div className="workspace-skeleton-card workspace-skeleton-activity">
                <span className="workspace-skeleton-block workspace-skeleton-panel-title" />
                {activityRows.map((row) => (
                  <div className="workspace-skeleton-activity-row" key={row}>
                    <span className="workspace-skeleton-block workspace-skeleton-activity-icon" />
                    <span className="workspace-skeleton-block workspace-skeleton-activity-copy" />
                    <span className="workspace-skeleton-block workspace-skeleton-activity-meta" />
                  </div>
                ))}
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  )
}

function AuthScreen({ onSubmit, authForm = emptyAuthState, onChange = () => {}, isSubmitting, error, notice, onForgotPassword, configError }) {
  const [mode, setMode] = useState('login')
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [showTermsScreen, setShowTermsScreen] = useState(false)

  if (showTermsScreen) {
    return (
      <TermsOfUseScreen
        onBack={() => setShowTermsScreen(false)}
        onAccept={mode === 'register' ? () => {
          setTermsAccepted(true)
          setShowTermsScreen(false)
        } : undefined}
      />
    )
  }

  return (
    <div className="auth-page min-h-screen text-slate-900" id="home">
      <header className="auth-header">
        <a href="#home" className="auth-brand" aria-label="PalDo home">
          <span className="auth-brand-mark"><img src="/paldo-koala.png" alt="" /></span>
        </a>
        <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex" aria-label="Main">
          <a href="#features" className="hover:text-violet-700">Study tools</a>
          <a href="#benefits" className="hover:text-violet-700">Your progress</a>
        </nav>
        <div className="auth-header-actions">
          <button type="button" onClick={() => setMode('login')} aria-pressed={mode === 'login'} className={`auth-header-link ${mode === 'login' ? 'is-selected' : ''}`}>Sign in</button>
          <button type="button" onClick={() => setMode('register')} aria-pressed={mode === 'register'} className="auth-header-cta">Sign up</button>
        </div>
      </header>

      <main className="auth-layout">
        <section className="auth-copy">
          <div className="auth-eyebrow"><Sparkles size={15} /> Your AI-powered study space</div>
          <h1>Make learning<br /><span>feel like progress.</span></h1>
          <p className="auth-description">Turn your class PDFs into clear notes, useful flashcards, and quizzes that help you feel ready for what’s next.</p>
          <div className="auth-feature-grid" id="features">
            <FeatureChip title="Study smarter" detail="Grounded notes from your PDFs" />
            <FeatureChip title="Practice your way" detail="Flashcards and flexible quizzes" />
            <FeatureChip title="See your growth" detail="Progress that keeps you moving" />
          </div>
          <div className="auth-preview" id="benefits" aria-label="PalDo learning progress preview">
            <div className="auth-preview-icon"><BookOpen size={18} /></div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-800">Your next study session</p>
              <p className="mt-1 text-xs text-slate-500">A calm plan, one concept at a time</p>
            </div>
            <span className="auth-preview-badge">Let’s go</span>
          </div>
        </section>

        <section className="auth-card">
          <div className="auth-geometric-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="mb-6">
            <p className="text-sm font-semibold text-violet-700">{mode === 'login' ? 'Welcome back' : 'Start your study journey'}</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{mode === 'login' ? 'Sign in to PalDo' : 'Create your account'}</h2>
            <p className="mt-1 text-sm text-slate-500">{mode === 'login' ? 'Pick up where you left off.' : 'Your personal learning workspace is a few details away.'}</p>
          </div>

          <form onSubmit={(event) => onSubmit ? onSubmit(event, mode, termsAccepted) : event.preventDefault()} className="space-y-4">
            {configError && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{configError}</p>}
            {mode === 'register' && (
              <InputField label="Full name" name="fullName" value={authForm.fullName} onChange={onChange} placeholder="Alex Morgan" autoComplete="name" required />
            )}
            <InputField label="Email" name="email" type="email" value={authForm.email} onChange={onChange} placeholder="you@example.com" autoComplete="email" required />
            <InputField label="Password" name="password" type="password" value={authForm.password} onChange={onChange} placeholder="Enter your password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
            {mode === 'register' && (
              <div className="auth-terms-consent">
                <input
                  id="auth-terms-accepted"
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(event) => setTermsAccepted(event.target.checked)}
                  required
                />
                <label htmlFor="auth-terms-accepted">I agree to PalDo’s</label>
                <button
                  type="button"
                  className="auth-terms-link"
                  onClick={() => setShowTermsScreen(true)}
                >
                  Read Terms of Use
                </button>
              </div>
            )}
            {mode === 'login' && onForgotPassword && (
              <div className="flex justify-end">
                <button type="button" onClick={onForgotPassword} disabled={isSubmitting} className="text-sm font-semibold text-violet-700 hover:text-violet-900 disabled:opacity-60">
                  Forgot password?
                </button>
              </div>
            )}
            {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
            {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</div>}
            <button type="submit" disabled={isSubmitting || !onSubmit || (mode === 'register' && !termsAccepted)} className="auth-submit-button">
              {isSubmitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
              <ArrowRight size={16} />
            </button>
            <p className="pt-1 text-center text-xs leading-5 text-slate-500">By continuing, you agree to use PalDo respectfully and keep your account details secure.</p>
          </form>
          {mode === 'login' && (
            <button
              type="button"
              className="auth-terms-link auth-terms-login-link"
              onClick={() => setShowTermsScreen(true)}
            >
              View Terms of Use
            </button>
          )}
        </section>
      </main>
    </div>
  )
}

function PasswordRecoveryScreen({ onComplete }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.')
      return
    }
    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }

    setBusy(true)
    setError('')
    try {
      await updateAccountPassword(password)
      onComplete()
    } catch (updateError) {
      setError(updateError.message || 'Could not update your password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page flex min-h-screen items-center justify-center px-4 py-10 text-slate-900">
      <form onSubmit={handleSubmit} className="auth-card w-full max-w-md space-y-5">
        <div>
          <p className="text-sm font-semibold text-violet-700">PalDo account</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Set a new password</h1>
          <p className="mt-1 text-sm text-slate-500">Choose a new password to finish account recovery.</p>
        </div>
        <label className="block">
          <span className="mb-2 block text-sm font-medium text-slate-700">New password</span>
          <input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-slate-800 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/20" />
        </label>
        <label className="block">
          <span className="mb-2 block text-sm font-medium text-slate-700">Confirm password</span>
          <input type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-slate-800 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/20" />
        </label>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <button type="submit" disabled={busy} className="auth-submit-button">
          {busy ? 'Updating…' : 'Update password'}
          <ArrowRight size={16} />
        </button>
      </form>
    </div>
  )
}

function AppShell({ theme, setTheme, user, logout, deleteAccount, materials, overview, recommendations, dashboardStats, refreshMaterials, refreshOverview, refreshRecommendations, error, clearError }) {
  const location = useLocation()
  const sectionEyebrows = {
    '/': 'YOUR LEARNING SPACE',
    '/tools': 'CREATE & PRACTICE',
    '/materials': 'YOUR LIBRARY',
    '/quiz': 'KNOWLEDGE CHECK',
    '/progress': 'YOUR LEARNING JOURNEY',
    '/recommendations': 'NEXT BEST STEPS',
    '/review': 'SPACED PRACTICE',
    '/profile': 'ACCOUNT SETTINGS',
  }
  const currentEyebrow = sectionEyebrows[location.pathname] || (location.pathname.startsWith('/materials/')
    ? 'YOUR LIBRARY'
    : sectionEyebrows['/'])
  const profileInitials = user.fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'S'

  return (
    <div className="app-shell app-frame min-h-screen text-slate-900 dark:text-slate-100">
      <div className="app-shell-layout flex min-h-screen">
        <aside className="sidebar-shell shrink-0" aria-label="Primary sidebar">
          <div className="sidebar-rail">
            <Link to="/" className="sidebar-brand-mark" aria-label="PalDo home">
              <img src="/paldo-koala.png" alt="" />
            </Link>
            <nav className="sidebar-nav" aria-label="Main navigation">
              <NavItem to="/" icon={LayoutDashboard} label="Dashboard" variant="sidebar" />
              <NavItem to="/tools" icon={BrainCircuit} label="AI Study Tools" variant="sidebar" />
              <NavItem to="/materials" icon={FileText} label="My Materials" variant="sidebar" />
              <NavItem to="/quiz" icon={NotebookPen} label="Quiz" variant="sidebar" />
              <NavItem to="/progress" icon={TrendingUp} label="Progress" variant="sidebar" />
              <NavItem to="/recommendations" icon={CompassIcon} label="Recommendations" variant="sidebar" />
              <NavItem to="/review" icon={Target} label="Review" variant="sidebar" />
            </nav>
            <nav className="sidebar-account-nav" aria-label="Account navigation">
              <button
                type="button"
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
                className="sidebar-theme-toggle"
              >
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              <NavItem to="/profile" icon={UserRound} label="Profile" variant="sidebar" />
              <button
                type="button"
                onClick={logout}
                aria-label="Log out"
                data-tooltip="Log out"
                className="sidebar-action-button"
              >
                <LogOut size={18} />
              </button>
            </nav>
          </div>
        </aside>

        <main className="app-shell-main flex-1">
          <header className="topbar-glass sticky top-0 z-10">
            <div className="topbar-inner">
              <div className="topbar-heading">
                <p className="topbar-eyebrow"><img src="/paldo-koala.png" alt="" />{currentEyebrow}</p>
              </div>
              <div className="topbar-actions">
                <div className="topbar-date" aria-label={`Today, ${formattedToday}`}>
                  <CalendarDays size={16} aria-hidden="true" />
                  <span>{formattedToday}</span>
                </div>
                <Link to="/profile" className="topbar-profile" aria-label={`Open ${user.fullName}'s profile`}>
                  <span className="topbar-avatar" aria-hidden="true">{profileInitials}</span>
                  <span className="topbar-profile-copy">
                    <strong>{user.fullName}</strong>
                    <small>Personal account</small>
                  </span>
                </Link>
              </div>
            </div>
          </header>

          <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
            {error && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-300">
              <span>{error}</span>
              <button type="button" className="font-semibold" onClick={clearError}>Dismiss</button>
            </div>}
            <Routes>
              <Route path="/" element={<Dashboard user={user} dashboardStats={dashboardStats} materials={materials} overview={overview} recommendations={recommendations} />} />
              <Route path="/materials" element={<MaterialsPage materials={materials} onRefresh={refreshMaterials} />} />
              <Route path="/materials/:materialId" element={<MaterialViewer />} />
              <Route path="/tools" element={<ToolsPage materials={materials} user={user} />} />
              <Route path="/quiz" element={<QuizPage onCompleted={() => { refreshOverview(); refreshRecommendations() }} />} />
              <Route path="/progress" element={<ProgressPage overview={overview} onRefresh={refreshOverview} />} />
              <Route path="/recommendations" element={<RecommendationsPage recommendations={recommendations} onRefresh={refreshRecommendations} />} />
              <Route path="/review" element={<ReviewPage />} />
              <Route path="/profile" element={<ProfilePage user={user} overview={overview} onDeleteAccount={deleteAccount} />} />
            </Routes>
          </div>
        </main>
      </div>
      <PalDoAssistant fullName={user.fullName} materials={materials} />
    </div>
  )
}

function Dashboard({ user, dashboardStats, materials, overview, recommendations }) {
  const chartData = overview.scoreHistory || []
  const latestScore = chartData.length ? Math.max(0, Math.min(100, Number(chartData[chartData.length - 1].score))) : null
  return (
    <div className="space-y-6">
      <section className="student-hero overflow-hidden rounded-3xl p-6 text-white">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.2em] text-sky-100">PalDo AI</p>
            <h2 className="mt-3 text-3xl font-bold">Welcome back, {user.fullName.split(' ')[0]}.</h2>
            <p className="mt-2 max-w-lg text-sky-50/90">Your learning momentum is strong. Use your latest material to sharpen important concepts and keep the study cycle moving.</p>
          </div>
          <div className="student-hero-focus rounded-2xl bg-white/10 p-3 backdrop-blur">
            <div className="text-sm text-sky-100">Current focus</div>
            <div className="mt-2 flex items-center gap-2 font-semibold">
              <BookOpen size={18} /> Active learning plan
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {dashboardStats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">{stat.label}</p>
                <p className="mt-3 text-3xl font-bold">{stat.value}</p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300">
                <stat.icon size={20} />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">{stat.detail}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="learning-progress-panel rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="learning-progress-header">
            <div className="flex items-center gap-3">
              <div className="learning-progress-icon"><TrendingUp size={18} /></div>
              <div>
                <h3 className="text-lg font-semibold">Learning progress</h3>
                <p className="mt-0.5 text-xs text-slate-500">Your recent quiz performance</p>
              </div>
            </div>
            <Link to="/progress" className="learning-progress-link">View analytics <ArrowRight size={14} /></Link>
          </div>
          {chartData.length === 0 ? (
            <div className="learning-progress-empty">
              <div className="learning-progress-empty-icon"><Target size={22} /></div>
              <div>
                <p className="font-semibold">Your progress starts with one quiz</p>
                <p className="mt-1 text-sm text-slate-500">Complete a quiz to see your results and track improvement here.</p>
                <Link to="/materials" className="learning-progress-link mt-3">Add study material <ArrowRight size={14} /></Link>
              </div>
            </div>
          ) : chartData.length === 1 ? (
            <div className="learning-progress-single">
              <div className="learning-progress-ring" style={{ '--progress': `${latestScore}%` }}>
                <div className="learning-progress-ring-center">
                  <strong>{latestScore}%</strong>
                  <span>latest score</span>
                </div>
              </div>
              <div className="learning-progress-single-copy">
                <span className="learning-progress-badge"><span /> First result in</span>
                <h4>Great start, {user.fullName.split(' ')[0]}!</h4>
                <p>Take another quiz to start seeing how your scores change over time.</p>
                <span className="learning-progress-date">{chartData[0].name || 'Latest quiz'} <span>•</span> First quiz</span>
              </div>
            </div>
          ) : (
            <>
              <div className="learning-progress-chart-summary">
                <span>Quiz score trend</span>
                <strong>{latestScore}% <small>latest</small></strong>
              </div>
              <div className="learning-progress-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="learningScoreFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#9b7cf6" stopOpacity={0.34} />
                        <stop offset="100%" stopColor="#9b7cf6" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray="4 5" stroke="rgba(148, 163, 184, 0.22)" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tickMargin={10} />
                    <YAxis domain={[0, 100]} ticks={[0, 50, 100]} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Area type="monotone" dataKey="score" stroke="#9b7cf6" strokeWidth={3} fill="url(#learningScoreFill)" activeDot={{ r: 6, fill: '#9b7cf6', stroke: '#fff', strokeWidth: 3 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-5 text-lg font-semibold">Recommended next activity</h3>
          <div className="space-y-4">
            {recommendations.slice(0, 3).map((item) => (
              <div key={item.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">{item.title}</p>
                  <span className="rounded-full bg-amber-100 px-2 py-1 text-[11px] font-medium text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">Suggested</span>
                </div>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{item.description}</p>
              </div>
            ))}
            {!recommendations.length && <p className="text-sm text-slate-500">Recommendations appear after you complete quizzes.</p>}
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="text-lg font-semibold">Recent activities</h3>
            <Link to="/materials" className="text-sm font-medium text-sky-500">All materials</Link>
          </div>
          <div className="space-y-4">
            {materials.length ? materials.slice(0, 3).map((material) => (
              <div key={material.id} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                <div>
                  <p className="font-medium">{material.title}</p>
                  <p className="text-sm text-slate-500">Study material uploaded</p>
                </div>
                <span className="text-xs text-slate-400">{formatDate(material.createdAt)}</span>
              </div>
            )) : (
              <p className="text-sm text-slate-500">Upload a PDF to begin building your study history.</p>
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="text-lg font-semibold">Materials</h3>
            <Link to="/tools" className="inline-flex items-center gap-1 text-sm font-medium text-sky-500">New study <ArrowRight size={14} /></Link>
          </div>
          <div className="space-y-3">
            {materials.length ? materials.slice(0, 3).map((material) => (
              <div key={material.id} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <div>
                  <p className="font-medium">{material.title}</p>
                  <p className="text-xs text-slate-500">Added {formatDate(material.createdAt)}</p>
                </div>
                <Link to={`/materials/${material.id}`} className="rounded-lg bg-sky-500 px-2.5 py-1.5 text-xs font-semibold text-white">Open PDF</Link>
              </div>
            )) : (
              <p className="text-sm text-slate-500">No materials uploaded yet.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

function MaterialsPage({ materials, onRefresh }) {
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [editingMaterialId, setEditingMaterialId] = useState('')
  const [titleDraft, setTitleDraft] = useState('')
  const [savingMaterialId, setSavingMaterialId] = useState('')
  const [deletingMaterialId, setDeletingMaterialId] = useState('')

  const handleUpload = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setUploading(true)
    setError('')

    try {
      const result = await uploadMaterial(file)
      event.target.value = ''
      await onRefresh()
      if (result.processingError) {
        setError(`PDF uploaded, but text processing failed: ${result.processingError}`)
      }
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the file.')
    } finally {
      event.target.value = ''
      setUploading(false)
    }
  }

  const readyMaterials = materials.filter((material) => material.status === 'processed').length
  const processingMaterials = materials.filter((material) => ['uploaded', 'extracting'].includes(material.status)).length

  const startRenaming = (material) => {
    setError('')
    setEditingMaterialId(material.id)
    setTitleDraft(material.title)
  }

  const handleRename = async (event, material) => {
    event.preventDefault()
    const nextTitle = titleDraft.trim()
    if (!nextTitle || nextTitle.length > 200) {
      setError('Enter a title between 1 and 200 characters.')
      return
    }

    setSavingMaterialId(material.id)
    setError('')
    try {
      await updateMaterialTitle(material.id, nextTitle)
      setEditingMaterialId('')
      await onRefresh()
    } catch (renameError) {
      setError(renameError.message || 'Could not rename this material.')
    } finally {
      setSavingMaterialId('')
    }
  }

  const handleDelete = async (material) => {
    const confirmed = window.confirm(
      `Delete "${material.title}"? Its saved summaries, flashcards, quizzes, and quiz attempts will also be permanently deleted.`,
    )
    if (!confirmed) return

    setDeletingMaterialId(material.id)
    setError('')
    try {
      await removeMaterial(material)
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete this material.')
    } finally {
      setDeletingMaterialId('')
      await onRefresh()
    }
  }

  return (
    <div className="materials-page space-y-6">
      <SectionHeader title="My Materials" description="Upload, review, and organize your learning resources." />
      <section className="materials-summary">
        <div className="materials-summary-copy">
          <span className="materials-summary-icon"><FileText size={20} /></span>
          <div>
            <p className="materials-eyebrow">YOUR LIBRARY</p>
            <h3>Study materials</h3>
            <p>Keep your course documents organized and ready to study.</p>
          </div>
        </div>
        <div className="materials-summary-stats">
          <div><strong>{materials.length}</strong><span>total files</span></div>
          <div><strong>{readyMaterials}</strong><span>ready to study</span></div>
          <div><strong>{processingMaterials}</strong><span>processing</span></div>
        </div>
      </section>
      {error && <p role="alert" className="materials-page-error">{error}</p>}

      <section className="materials-upload-panel">
        <div className="materials-upload-copy">
          <span className="materials-upload-icon"><Upload size={18} /></span>
          <div>
            <h3>Add a study document</h3>
            <p>Upload a PDF to create summaries, flashcards, and quizzes. Maximum file size: 50 MB.</p>
          </div>
        </div>
        <label className={`materials-upload-button ${uploading ? 'is-uploading' : ''}`}>
          <input type="file" accept="application/pdf" className="sr-only" disabled={uploading} onChange={handleUpload} />
          {uploading ? <span className="materials-upload-spinner" aria-hidden="true" /> : <Upload size={16} />}
          <span>{uploading ? 'Uploading PDF…' : 'Choose PDF'}</span>
        </label>
      </section>

      {materials.length ? (
        <section className="materials-library" aria-label="Uploaded study materials">
          <div className="materials-library-heading">
            <div><h3>Your files</h3><p>{materials.length} {materials.length === 1 ? 'document' : 'documents'} in your library</p></div>
          </div>
          <div className="materials-list">
            {materials.map((material) => {
              const isReady = material.status === 'processed'
              const isFailed = material.status === 'failed'
              const isProcessing = ['uploaded', 'extracting'].includes(material.status)
              const statusLabel = isReady ? 'Ready' : isFailed ? 'Needs attention' : isProcessing ? 'Processing' : material.status || 'Processing'
              const isBusy = Boolean(savingMaterialId || deletingMaterialId)
              return (
                <article key={material.id} className="material-row">
                  <span className="material-row-icon"><FileText size={19} /></span>
                  <div className="material-row-details">
                    {editingMaterialId === material.id ? (
                      <form className="material-rename-form" onSubmit={(event) => handleRename(event, material)}>
                        <label className="sr-only" htmlFor={`material-title-${material.id}`}>Material title</label>
                        <input
                          id={`material-title-${material.id}`}
                          value={titleDraft}
                          onChange={(event) => setTitleDraft(event.target.value)}
                          maxLength={200}
                          required
                          autoFocus
                          disabled={isBusy}
                        />
                        <div className="material-rename-actions">
                          <button type="submit" disabled={isBusy}>
                            {savingMaterialId === material.id ? 'Saving…' : 'Save'}
                          </button>
                          <button type="button" onClick={() => setEditingMaterialId('')} disabled={isBusy}>Cancel</button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <h4 title={material.title}>{material.title}</h4>
                        <p title={material.fileName}>{material.fileName}</p>
                      </>
                    )}
                  </div>
                  <div className="material-row-meta">
                    <span className={`material-status ${isReady ? 'is-ready' : isFailed ? 'is-failed' : 'is-pending'}`}>
                      {isReady ? <CheckCircle2 size={13} /> : <span className="material-status-dot" />}
                      {statusLabel}
                    </span>
                    <span>{isReady ? `${material.pages || 0} pages` : 'Added'} · {formatDate(material.createdAt)}</span>
                  </div>
                  <div className="material-row-actions">
                    <Link to={`/materials/${material.id}`} className="material-open-link">
                      Open PDF <ExternalLink size={14} />
                    </Link>
                    <button
                      type="button"
                      className="material-action-button"
                      onClick={() => startRenaming(material)}
                      disabled={isBusy || Boolean(editingMaterialId)}
                      aria-label={`Rename ${material.title}`}
                    >
                      <Pencil size={14} /> Rename
                    </button>
                    <button
                      type="button"
                      className="material-action-button is-destructive"
                      onClick={() => handleDelete(material)}
                      disabled={isBusy || Boolean(editingMaterialId)}
                      aria-label={`Delete ${material.title}`}
                    >
                      <Trash2 size={14} />
                      {deletingMaterialId === material.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      ) : (
        <section className="materials-empty-state">
          <span className="materials-empty-icon"><FileText size={22} /></span>
          <h3>Your library is ready for its first PDF</h3>
          <p>Upload a course document to start building study materials based on your class content.</p>
        </section>
      )}
    </div>
  )
}

function MaterialViewer() {
  const { materialId } = useParams()
  const [pdfState, setPdfState] = useState({ materialId: '', pdfUrl: '', downloadUrl: '', error: '', loading: true })
  const [savedContent, setSavedContent] = useState({
    materialId: '',
    summaries: [],
    flashcards: [],
    error: '',
    loading: true,
  })

  useEffect(() => {
    let active = true
    Promise.all([getMaterialPdfUrl(materialId), getMaterialPdfUrl(materialId, true)])
      .then(([viewUrl, fileUrl]) => {
        if (active) setPdfState({ materialId, pdfUrl: viewUrl, downloadUrl: fileUrl, error: '', loading: false })
      })
      .catch((loadError) => {
        if (active) setPdfState({
          materialId,
          pdfUrl: '',
          downloadUrl: '',
          error: loadError.message || 'Could not open this PDF.',
          loading: false,
        })
      })

    return () => {
      active = false
    }
  }, [materialId])
  useEffect(() => {
    let active = true
    getMaterialStudyContent(materialId)
      .then(({ summaries, flashcards }) => {
        if (active) setSavedContent({ materialId, summaries, flashcards, error: '', loading: false })
      })
      .catch((loadError) => {
        if (active) {
          setSavedContent({
            materialId,
            summaries: [],
            flashcards: [],
            error: loadError.message || 'Could not load saved study content.',
            loading: false,
          })
        }
      })

    return () => {
      active = false
    }
  }, [materialId])
  const currentPdfState = pdfState.materialId === materialId
  const pdfUrl = currentPdfState ? pdfState.pdfUrl : ''
  const downloadUrl = currentPdfState ? pdfState.downloadUrl : ''
  const error = currentPdfState ? pdfState.error : ''
  const loading = !currentPdfState || pdfState.loading
  const currentSavedContent = savedContent.materialId === materialId ? savedContent : null
  const savedContentLoading = !currentSavedContent || currentSavedContent.loading
  const savedContentError = currentSavedContent?.error || ''
  const summaries = currentSavedContent?.summaries || []
  const flashcards = currentSavedContent?.flashcards || []

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/materials" className="text-sm font-medium text-sky-600 hover:text-sky-500 dark:text-sky-300">← Back to materials</Link>
          <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">PDF viewer</h2>
          <p className="text-sm text-slate-500">Private link expires after one hour.</p>
        </div>
        {pdfUrl && (
          <div className="flex gap-2">
            <a href={downloadUrl} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold dark:border-slate-700 dark:bg-slate-900">
              <Download size={15} /> Download
            </a>
            <a href={pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500">
              <ExternalLink size={15} /> Open in new tab
            </a>
          </div>
        )}
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-300">{error}</div>}
      {loading ? (
        <div className="flex min-h-[60vh] items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">Loading secure PDF…</div>
      ) : pdfUrl ? (
        <iframe title="Uploaded study PDF" src={pdfUrl} className="h-[72vh] min-h-[500px] w-full rounded-2xl border border-slate-200 bg-white dark:border-slate-800" />
      ) : null}
      <section className="saved-study-content" aria-labelledby="saved-study-content-title">
        <div className="saved-study-content-heading">
          <div>
            <h3 id="saved-study-content-title">Saved study content</h3>
            <p>Your generated summaries and flashcards for this PDF.</p>
          </div>
          <Link to="/tools" className="saved-study-generate-link">Generate more</Link>
        </div>
        {savedContentError && <p role="alert" className="materials-page-error">{savedContentError}</p>}
        {savedContentLoading ? (
          <p className="saved-study-message">Loading saved study content…</p>
        ) : savedContentError ? null : summaries.length || flashcards.length ? (
          <div className="saved-study-content-list">
            {summaries.map((summary) => (
              <article key={summary.id} className="saved-study-item">
                <div className="saved-study-item-heading">
                  <h4>{summary.summary_title || 'Summary'}</h4>
                  <time>{formatDate(summary.created_at)}</time>
                </div>
                <p className="saved-summary-text">{summary.summary_text}</p>
                {Array.isArray(summary.key_points) && summary.key_points.length > 0 && (
                  <ul className="saved-study-key-points">
                    {summary.key_points.map((point, index) => <li key={`${summary.id}-point-${index}`}>{point}</li>)}
                  </ul>
                )}
                {Array.isArray(summary.citations) && summary.citations.length > 0 && (
                  <p className="saved-study-sources">Sources: {summary.citations.map((page) => `p. ${page}`).join(', ')}</p>
                )}
              </article>
            ))}
            {flashcards.map((flashcard) => (
              <article key={flashcard.id} className="saved-study-item saved-study-flashcard">
                <div className="saved-study-item-heading">
                  <h4>Flashcard</h4>
                  <span>{formatDate(flashcard.created_at)}</span>
                </div>
                <p><strong>Question</strong>{flashcard.front}</p>
                <p><strong>Answer</strong>{flashcard.back}</p>
                {flashcard.source_pages?.length > 0 && (
                  <p className="saved-study-sources">Sources: {flashcard.source_pages.map((page) => `p. ${page}`).join(', ')}</p>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="saved-study-message">
            <p>No saved summaries or flashcards yet.</p>
            <p>Use AI Study Tools to generate content from this PDF.</p>
          </div>
        )}
      </section>
    </div>
  )
}

function ToolsPage({ materials, user }) {
  const navigate = useNavigate()
  const [selectedDifficulty, setSelectedDifficulty] = useState(() => getPreferredDifficulty(user.id))
  const [selectedMaterialId, setSelectedMaterialId] = useState('')
  const [topic, setTopic] = useState('Core concepts')
  const [pageRange, setPageRange] = useState('Entire document')
  const [questionCount, setQuestionCount] = useState(10)
  const [selectedQuestionTypes, setSelectedQuestionTypes] = useState(['multiple_choice'])
  const [summary, setSummary] = useState('')
  const [flashcards, setFlashcards] = useState([])
  const [generatedQuizId, setGeneratedQuizId] = useState('')
  const [error, setError] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [generatingType, setGeneratingType] = useState('')
  const [activeOutput, setActiveOutput] = useState('summary')
  const [currentFlashcardIndex, setCurrentFlashcardIndex] = useState(0)
  const activeMaterialId = selectedMaterialId || String(materials[0]?.id || '')
  const isBusy = isGenerating || Boolean(generatingType)

  const formatSummary = (generatedSummary) => [
    generatedSummary.overview,
    ...generatedSummary.key_points.map((point) => `• ${point}`),
    `Sources: ${generatedSummary.citations.map((page) => `p.${page}`).join(', ')}`,
  ].join('\n\n')

  const formatFlashcards = (generatedCards) => generatedCards.map((card) => ({
    question: card.front,
    answer: `${card.back} (Source: ${card.source_pages.map((page) => `p.${page}`).join(', ')})`,
  }))

  const runContentGenerator = async (outputType) => {
    if (!activeMaterialId) {
      setError('Select a material before generating study content.')
      return
    }

    setGeneratingType(outputType)
    setActiveOutput(outputType)
    setError('')
    try {
      const result = await generateStudyPack({
        materialId: activeMaterialId,
        topic,
        pageRange,
        difficulty: selectedDifficulty,
        outputType,
      })
      if (outputType === 'summary') {
        setSummary(formatSummary(result.summary))
      } else {
        setFlashcards(formatFlashcards(result.flashcards || []))
        setCurrentFlashcardIndex(0)
      }
    } catch (generateError) {
      setError(generateError.message || `Could not generate ${outputType} for the selected PDF.`)
    } finally {
      setGeneratingType('')
    }
  }

  const runGenerator = async () => {
    if (!activeMaterialId) {
      setError('Select a material before generating study content.')
      return
    }
    if (!Number.isInteger(Number(questionCount)) || Number(questionCount) < 10 || Number(questionCount) > 30) {
      setError('Choose between 10 and 30 quiz questions.')
      return
    }
    if (!selectedQuestionTypes.length) {
      setError('Select at least one question format.')
      return
    }

    setIsGenerating(true)
    setError('')
    setSummary('')
    setFlashcards([])
    setGeneratedQuizId('')
    setCurrentFlashcardIndex(0)
    setActiveOutput('summary')

    const payload = {
      materialId: activeMaterialId,
      topic,
      pageRange,
      difficulty: selectedDifficulty,
      questionCount: Number(questionCount),
      questionTypes: selectedQuestionTypes,
    }

    try {
      const studyPack = await generateStudyPack({ ...payload, outputType: 'study_pack' })
      setSummary(formatSummary(studyPack.summary))
      setFlashcards(formatFlashcards(studyPack.flashcards || []))
      setGeneratedQuizId(studyPack.quiz?.id ? String(studyPack.quiz.id) : '')
    } catch (generateError) {
      setError(generateError.message || 'Could not generate study content for the selected PDF.')
    } finally {
      setIsGenerating(false)
    }
  }

  const handleMaterialChange = (materialId) => {
    setSelectedMaterialId(materialId)
    setSummary('')
    setFlashcards([])
    setGeneratedQuizId('')
    setCurrentFlashcardIndex(0)
    setActiveOutput('summary')
    setError('')
  }

  return (
    <div className="study-tools-page space-y-6">
      <SectionHeader title="AI Study Tools" description="Generate summaries, flashcards, and quizzes grounded in the selected PDF." />
      <div className="study-tools-layout grid gap-6 xl:grid-cols-[minmax(340px,0.9fr)_minmax(0,1.1fr)]">
        <section className="study-config-card">
          <div className="study-card-heading">
            <span className="study-card-heading-icon"><BrainCircuit size={19} /></span>
            <div><h3>Build a study pack</h3><p>Choose the source and practice settings.</p></div>
          </div>
          <div className="study-config-fields">
            <label className="study-field">
              <span>Source material</span>
              <select
                value={activeMaterialId}
                onChange={(event) => handleMaterialChange(event.target.value)}
                disabled={isBusy}
                className="study-control"
              >
                {materials.length ? materials.map((material) => (
                  <option key={material.id} value={material.id}>{material.title}</option>
                )) : <option value="">Upload a PDF first</option>}
              </select>
            </label>
            <label className="study-field">
              <span>Study topic</span>
              <input value={topic} onChange={(event) => setTopic(event.target.value)} className="study-control" />
            </label>
            <label className="study-field">
              <span>Pages to focus on</span>
              <input value={pageRange} onChange={(event) => setPageRange(event.target.value)} className="study-control" />
            </label>
            <div className="study-field">
              <span>Difficulty</span>
              <div className="difficulty-selector" role="group" aria-label="Study content difficulty">
                {QUIZ_DIFFICULTIES.map((level) => (
                  <button key={level} type="button" aria-pressed={selectedDifficulty === level} onClick={() => {
                    try {
                      localStorage.setItem(`paldo-difficulty:${user.id}`, level)
                      setSelectedDifficulty(level)
                      setError('')
                    } catch (preferenceError) {
                      setError(preferenceError.message || 'Could not save your quiz difficulty in this browser.')
                    }
                  }} className={`difficulty-option ${selectedDifficulty === level ? 'is-selected' : ''}`}>
                    {level.toLowerCase()}
                  </button>
                ))}
              </div>
            </div>
            <label className="study-field">
              <span>Number of quiz questions</span>
              <input
                type="number"
                min="10"
                max="30"
                step="1"
                value={questionCount}
                onChange={(event) => setQuestionCount(event.target.value)}
                className="study-control"
              />
              <small>Choose between 10 and 30 questions.</small>
            </label>
            <fieldset className="study-field">
              <legend>Question formats</legend>
              <div className="question-format-grid">
                {[
                  ['multiple_choice', 'Multiple choice'],
                  ['identification', 'Identification'],
                  ['enumeration', 'Enumeration'],
                  ['true_false', 'True / false'],
                ].map(([value, label]) => {
                  const checked = selectedQuestionTypes.includes(value)
                  return (
                    <label key={value} className={`question-format-option ${checked ? 'is-selected' : ''}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setSelectedQuestionTypes((current) => checked
                          ? current.filter((type) => type !== value)
                          : [...current, value])}
                      />
                      <span>{label}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
            <button type="button" onClick={runGenerator} disabled={isBusy || !activeMaterialId} className="study-generate-button">
              {isGenerating ? <span className="materials-upload-spinner" aria-hidden="true" /> : <Sparkles size={16} />}
              {isGenerating ? 'Generating your complete study pack…' : 'Generate complete study pack'}
            </button>
            <small className="study-full-pack-hint">Creates a summary, flashcards, and a quiz together. Use the tabs to generate either study tool on its own.</small>
            {generatedQuizId && (
              <button
                type="button"
                onClick={() => navigate('/quiz', { state: { quizId: generatedQuizId } })}
                className="study-start-quiz-button"
              >
                <NotebookPen size={16} />
                Start generated quiz
                <ArrowRight size={16} />
              </button>
            )}
            {!materials.length && <p className="study-form-hint">Upload a PDF in <Link to="/materials">My Materials</Link> before generating a study pack.</p>}
            {error && <p role="alert" className="study-form-error">{error}</p>}
          </div>
        </section>

        <div className="study-output-column">
          <div className="study-output-tabs" role="tablist" aria-label="Study tool">
            <button
              id="study-summary-tab"
              type="button"
              role="tab"
              aria-selected={activeOutput === 'summary'}
              aria-controls="study-output-panel"
              className={activeOutput === 'summary' ? 'is-active' : ''}
              onClick={() => setActiveOutput('summary')}
            >
              <FileText size={16} /> Summary
              {summary && <span className="study-tab-status" aria-label="Generated" />}
            </button>
            <button
              id="study-flashcards-tab"
              type="button"
              role="tab"
              aria-selected={activeOutput === 'flashcards'}
              aria-controls="study-output-panel"
              className={activeOutput === 'flashcards' ? 'is-active' : ''}
              onClick={() => setActiveOutput('flashcards')}
            >
              <BookOpen size={16} /> Flashcards
              {flashcards.length > 0 && <span className="study-tab-count">{flashcards.length}</span>}
            </button>
          </div>
          <section
            id="study-output-panel"
            className="study-output-card study-output-panel"
            role="tabpanel"
            aria-labelledby={activeOutput === 'summary' ? 'study-summary-tab' : 'study-flashcards-tab'}
          >
            {activeOutput === 'summary' ? (
              <>
                <div className="study-card-heading">
                  <span className="study-card-heading-icon study-card-heading-icon-blue"><FileText size={18} /></span>
                  <div><h3>Summary</h3><p>Key ideas from your selected material.</p></div>
                  {summary && <span className="study-output-badge">Generated</span>}
                </div>
                <button
                  type="button"
                  onClick={() => runContentGenerator('summary')}
                  disabled={isBusy || !activeMaterialId}
                  className="study-content-generate-button"
                >
                  {generatingType === 'summary' ? <span className="materials-upload-spinner" aria-hidden="true" /> : <Sparkles size={15} />}
                  {generatingType === 'summary' ? 'Generating summary…' : 'Generate summary'}
                </button>
                {summary ? (
                  <pre className="study-summary-content">{summary}</pre>
                ) : (
                  <div className="study-output-empty">
                    <span><FileText size={19} /></span>
                    <p>Your summary will appear here. Generate it independently whenever you are ready.</p>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="study-card-heading">
                  <span className="study-card-heading-icon study-card-heading-icon-pink"><BookOpen size={18} /></span>
                  <div><h3>Flashcards</h3><p>Review one concept at a time.</p></div>
                  {flashcards.length > 0 && <span className="study-output-badge">{flashcards.length} cards</span>}
                </div>
                <button
                  type="button"
                  onClick={() => runContentGenerator('flashcards')}
                  disabled={isBusy || !activeMaterialId}
                  className="study-content-generate-button"
                >
                  {generatingType === 'flashcards' ? <span className="materials-upload-spinner" aria-hidden="true" /> : <Sparkles size={15} />}
                  {generatingType === 'flashcards' ? 'Generating flashcards…' : 'Generate flashcards'}
                </button>
                {flashcards.length ? (
                  <>
                    <div className="study-flashcard-toolbar">
                      <span>Card {currentFlashcardIndex + 1} of {flashcards.length}</span>
                      <div>
                        <button
                          type="button"
                          aria-label="Previous flashcard"
                          onClick={() => setCurrentFlashcardIndex((index) => Math.max(0, index - 1))}
                          disabled={currentFlashcardIndex === 0}
                        >
                          <ChevronLeft size={17} />
                        </button>
                        <button
                          type="button"
                          aria-label="Next flashcard"
                          onClick={() => setCurrentFlashcardIndex((index) => Math.min(flashcards.length - 1, index + 1))}
                          disabled={currentFlashcardIndex >= flashcards.length - 1}
                        >
                          <ChevronRight size={17} />
                        </button>
                      </div>
                    </div>
                    <div className="study-flashcard-list">
                      <StudyFlashcard
                        key={`${flashcards[currentFlashcardIndex].question}-${currentFlashcardIndex}`}
                        card={flashcards[currentFlashcardIndex]}
                        index={currentFlashcardIndex}
                      />
                    </div>
                  </>
                ) : (
                  <div className="study-output-empty">
                    <span><BookOpen size={19} /></span>
                    <p>Generate flashcards independently, then review them one at a time here.</p>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

function StudyFlashcard({ card, index }) {
  const [isRevealed, setIsRevealed] = useState(false)
  const cardNumber = String(index + 1).padStart(2, '0')

  return (
    <article className={`study-flashcard${isRevealed ? ' is-revealed' : ''}`} aria-label={`Flashcard ${index + 1}`}>
      <div className="study-flashcard-inner">
        <div className="study-flashcard-face study-flashcard-front" aria-hidden={isRevealed}>
          <div>
            <span className="study-flashcard-label">FLASHCARD {cardNumber}</span>
            <p className="study-flashcard-question"><strong>Q</strong>{card.question}</p>
          </div>
          <button
            type="button"
            className="study-flashcard-action"
            onClick={() => setIsRevealed(true)}
            tabIndex={isRevealed ? -1 : 0}
          >
            Reveal answer
            <ArrowRight size={15} />
          </button>
        </div>
        <div className="study-flashcard-face study-flashcard-back" aria-hidden={!isRevealed}>
          <div>
            <span className="study-flashcard-label">ANSWER</span>
            <p className="study-flashcard-answer"><strong>A</strong>{card.answer}</p>
          </div>
          <button
            type="button"
            className="study-flashcard-action"
            onClick={() => setIsRevealed(false)}
            tabIndex={isRevealed ? 0 : -1}
          >
            <ArrowRight size={15} className="study-flashcard-return-icon" />
            Show question
          </button>
        </div>
      </div>
    </article>
  )
}

function QuizPage({ onCompleted }) {
  const [quizzes, setQuizzes] = useState([])
  const [selectedQuizId, setSelectedQuizId] = useState('')
  const [questions, setQuestions] = useState([])
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState('')
  const [attemptId, setAttemptId] = useState(null)
  const [submission, setSubmission] = useState([])
  const [resultSummary, setResultSummary] = useState(null)
  const [error, setError] = useState('')
  const [loadingQuizzes, setLoadingQuizzes] = useState(true)
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deletingQuiz, setDeletingQuiz] = useState(false)
  const location = useLocation()

  const startQuiz = useCallback(async (quizId, resetResult = true) => {
    if (!quizId) return

    if (resetResult) {
      setResultSummary(null)
      setSubmission([])
    }

    setStarting(true)
    setError('')
    try {
      const response = await createQuizAttempt(quizId)
      setQuestions(response.questions || [])
      setAttemptId(response.attemptId)
      setCurrentQuestionIndex(0)
      setSelectedAnswer('')
    } catch (startError) {
      setQuestions([])
      setAttemptId(null)
      setError(startError.message || 'Could not start this quiz.')
    } finally {
      setStarting(false)
    }
  }, [])

  useEffect(() => {
    const loadQuizzes = async () => {
      setLoadingQuizzes(true)
      try {
        const list = await listQuizzes()
        setQuizzes(list)
        if (list.length) {
          const nextQuizId = location.state?.quizId ? String(location.state.quizId) : String(list[0].id)
          setSelectedQuizId(nextQuizId)
          await startQuiz(nextQuizId, false)
        }
      } catch (loadError) {
        setError(loadError.message || 'Could not load quiz data.')
      } finally {
        setLoadingQuizzes(false)
      }
    }

    loadQuizzes()
  }, [location.state?.quizId, startQuiz])

  const submitAnswer = async () => {
    if (!questions.length || !attemptId) return

    const question = questions[currentQuestionIndex]
    const usesOptions = ['multiple_choice', 'true_false'].includes(question.questionType || 'multiple_choice')
    if (!selectedAnswer.trim()) return
    const nextAnswer = usesOptions
      ? { questionId: question.id, selectedIndex: question.options.indexOf(selectedAnswer) }
      : { questionId: question.id, answerText: selectedAnswer.trim() }
    const nextSubmission = [...submission, nextAnswer]

    if (currentQuestionIndex < questions.length - 1) {
      setSubmission(nextSubmission)
      setCurrentQuestionIndex((value) => value + 1)
      setSelectedAnswer('')
      return
    }

    setSubmitting(true)
    try {
      const response = await submitQuiz(attemptId, nextSubmission)
      setResultSummary(response)
      setQuestions([])
      setAttemptId(null)
      setSubmission([])
      setSelectedAnswer('')
      setError('')
      onCompleted()
    } catch (submitError) {
      setError(submitError.message || 'Could not submit the quiz. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const deleteSelectedQuiz = async () => {
    const quiz = quizzes.find((item) => String(item.id) === selectedQuizId)
    if (!quiz || starting || submitting || deletingQuiz) return

    const questionCount = Number(quiz.question_count) || 0
    const questionLabel = `${questionCount} saved ${questionCount === 1 ? 'question' : 'questions'}`
    const confirmed = window.confirm(
      `Delete "${quiz.title}" and its ${questionLabel}? This also permanently deletes this quiz's saved attempts and score history. Other quiz progress will be kept.`,
    )
    if (!confirmed) return

    setDeletingQuiz(true)
    setError('')
    try {
      await removeQuiz(quiz.id)
      const remainingQuizzes = quizzes.filter((item) => String(item.id) !== selectedQuizId)
      setQuizzes(remainingQuizzes)
      setSelectedQuizId(remainingQuizzes.length ? String(remainingQuizzes[0].id) : '')
      setQuestions([])
      setAttemptId(null)
      setCurrentQuestionIndex(0)
      setSelectedAnswer('')
      setSubmission([])
      setResultSummary(null)
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete this quiz.')
    } finally {
      setDeletingQuiz(false)
    }
  }

  const question = questions[currentQuestionIndex]
  const usesOptions = question && ['multiple_choice', 'true_false'].includes(question.questionType || 'multiple_choice')
  const questionProgress = questions.length ? ((currentQuestionIndex + 1) / questions.length) * 100 : 0

  return (
    <div className="quiz-page space-y-6">
      <SectionHeader title="Quiz practice" description="Focus on one question at a time and get clear feedback on what you know." />
      {error && <div role="alert" className="quiz-error"><X size={16} /><span>{error}</span></div>}
      <section className="quiz-session-card">
        <div className="quiz-toolbar">
          <label className="quiz-select-field">
            <span>Assessment</span>
            <select
              value={selectedQuizId}
              disabled={!quizzes.length || starting || submitting || deletingQuiz}
              onChange={async (event) => {
                const nextQuizId = event.target.value
                setSelectedQuizId(nextQuizId)
                if (nextQuizId) await startQuiz(nextQuizId)
              }}
            >
              {quizzes.length ? quizzes.map((quiz) => (
                <option key={quiz.id} value={quiz.id}>{quiz.title}</option>
              )) : <option value="">No quizzes available</option>}
            </select>
          </label>
          <div className="quiz-toolbar-actions">
            <button type="button" onClick={() => selectedQuizId && startQuiz(selectedQuizId)} disabled={!selectedQuizId || starting || submitting || deletingQuiz} className="quiz-restart-button">
              {starting ? 'Preparing…' : 'Restart quiz'}
            </button>
            <button
              type="button"
              onClick={deleteSelectedQuiz}
              disabled={!selectedQuizId || starting || submitting || deletingQuiz}
              className="quiz-restart-button quiz-delete-button"
              aria-label="Delete selected quiz and its questions"
              title="Delete selected quiz and its questions"
            >
              <Trash2 size={15} aria-hidden="true" />
              {deletingQuiz ? 'Deleting…' : 'Delete quiz'}
            </button>
          </div>
        </div>

        {resultSummary ? (
          <div className="quiz-result">
            <div className="quiz-result-hero">
              <span className="quiz-result-icon"><Trophy size={22} /></span>
              <div className="quiz-result-copy">
                <span>ASSESSMENT COMPLETE</span>
                <h3>{Number(resultSummary.percent) >= 80 ? 'Excellent work!' : 'Quiz complete'}</h3>
                <p>You answered {resultSummary.score} of {resultSummary.totalQuestions} questions correctly.</p>
              </div>
              <div className="quiz-result-score">
                <strong>{resultSummary.percent}%</strong>
                <span>final score</span>
              </div>
            </div>
            <div className="quiz-result-list">
              <div className="quiz-result-list-heading"><h4>Answer review</h4><span>{(resultSummary.answers || []).length} questions</span></div>
              {(resultSummary.answers || []).map((answer, index) => (
                <article key={answer.questionId} className={`quiz-result-answer ${answer.isCorrect ? 'is-correct' : 'needs-review'}`}>
                  <div className="quiz-result-answer-heading">
                    <span className={`quiz-result-status ${answer.isCorrect ? 'is-correct' : 'needs-review'}`}>
                      {answer.isCorrect ? <CheckCircle2 size={14} /> : <X size={14} />}
                    </span>
                    <span>Question {index + 1}</span>
                    <strong>{answer.isCorrect ? 'Correct' : 'Review this answer'}</strong>
                  </div>
                  <p><b>Your answer</b> {answer.selectedAnswer || 'No answer submitted'}</p>
                  {!answer.isCorrect && <p><b>Correct answer</b> {answer.correctAnswer}</p>}
                  {answer.explanation && <p className="quiz-result-explanation">{answer.explanation}</p>}
                </article>
              ))}
            </div>
          </div>
        ) : loadingQuizzes || starting ? (
          <div className="quiz-loading" role="status"><span className="recommendation-loading-spinner" /><p>Preparing your quiz…</p></div>
        ) : question ? (
          <div className="quiz-question">
            <div className="quiz-progress-heading">
              <div>
                <span>QUESTION {String(currentQuestionIndex + 1).padStart(2, '0')} <i>/ {String(questions.length).padStart(2, '0')}</i></span>
                <p>{submission.length} of {questions.length} answers submitted</p>
              </div>
              <span className="quiz-question-type">{(question.questionType || 'multiple_choice').replaceAll('_', ' ')}<i />{question.topic || 'General review'}</span>
            </div>
            <div className="quiz-progress-track" role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={currentQuestionIndex + 1}>
              <span style={{ width: `${questionProgress}%` }} />
            </div>
            <h3 className="quiz-question-prompt">{question.prompt}</h3>
            <p className="quiz-question-instruction">{usesOptions ? 'Select the best answer.' : question.questionType === 'enumeration' ? 'Enter one item per line.' : 'Write your answer below.'}</p>
            <div className="quiz-answer-options">
              {usesOptions ? question.options?.map((option, index) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selectedAnswer === option}
                  onClick={() => setSelectedAnswer(option)}
                  className={`quiz-answer-option ${selectedAnswer === option ? 'is-selected' : ''}`}
                >
                  <span className="quiz-option-letter">{String.fromCharCode(65 + index)}</span>
                  <span className="quiz-option-text">{option}</span>
                  {selectedAnswer === option && <CheckCircle2 size={17} className="quiz-option-check" />}
                </button>
              )) : (
                <label className="quiz-written-answer">
                  <span>{question.questionType === 'enumeration' ? 'Your response' : 'Your answer'}</span>
                  {question.questionType === 'enumeration' ? (
                    <textarea
                      rows={5}
                      value={selectedAnswer}
                      onChange={(event) => setSelectedAnswer(event.target.value)}
                      placeholder="Type each item on a new line"
                    />
                  ) : (
                    <input
                      value={selectedAnswer}
                      onChange={(event) => setSelectedAnswer(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          if (selectedAnswer.trim()) submitAnswer()
                        }
                      }}
                      placeholder="Type your answer"
                    />
                  )}
                </label>
              )}
            </div>
            <div className="quiz-question-footer">
              <p>{selectedAnswer.trim() ? 'Answer selected. You can continue when ready.' : 'Select or enter an answer to continue.'}</p>
              <button type="button" onClick={submitAnswer} disabled={!selectedAnswer.trim() || submitting} className="quiz-next-button">
                {submitting ? 'Submitting…' : currentQuestionIndex < questions.length - 1 ? 'Next question' : 'Submit quiz'} <ArrowRight size={16} />
              </button>
            </div>
          </div>
        ) : (
          <div className="quiz-empty-state">
            <span className="quiz-empty-icon">{quizzes.length ? <NotebookPen size={23} /> : <Sparkles size={23} />}</span>
            <h3>{quizzes.length ? 'Ready when you are' : 'Your first quiz starts with a study pack'}</h3>
            <p>{quizzes.length ? 'Choose an assessment above and restart it to begin practicing.' : 'Generate a quiz from one of your PDFs to practice concepts from your course materials.'}</p>
            {quizzes.length ? (
              <button type="button" onClick={() => selectedQuizId && startQuiz(selectedQuizId)} disabled={!selectedQuizId} className="quiz-next-button">Start quiz <ArrowRight size={16} /></button>
            ) : (
              <Link to="/tools" className="quiz-next-button">Go to AI study tools <ArrowRight size={16} /></Link>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

function ProgressPage({ overview, onRefresh }) {
  useEffect(() => {
    onRefresh()
  }, [onRefresh])

  const chartData = overview.scoreHistory || []
  const topicData = overview.topicMastery || []
  const weakTopics = overview.weakTopics || []
  const attempts = Number(overview.totalAttempts || 0)
  const sortedTopics = [...topicData].sort((left, right) => Number(left.value) - Number(right.value))
  const focusSummary = weakTopics.length
    ? `${weakTopics.slice(0, 2).join(', ')}${weakTopics.length > 2 ? ` +${weakTopics.length - 2} more` : ''}`
    : topicData.length ? 'No topics below 60%' : 'No topic data yet'
  const metrics = [
    {
      label: 'Quiz attempts',
      value: attempts || '—',
      detail: attempts ? 'Submitted quizzes' : 'Complete a quiz to begin',
      icon: Trophy,
      tone: 'violet',
    },
    {
      label: 'Average score',
      value: attempts ? `${overview.averageScore || 0}%` : '—',
      detail: attempts ? 'Across all submitted quizzes' : 'Your results will appear here',
      icon: TrendingUp,
      tone: 'blue',
    },
    {
      label: 'Overall mastery',
      value: topicData.length ? `${overview.overallProgress || 0}%` : '—',
      detail: topicData.length ? `Across ${topicData.length} ${topicData.length === 1 ? 'topic' : 'topics'}` : 'Build mastery with each quiz',
      icon: BrainCircuit,
      tone: 'teal',
    },
    {
      label: 'Topics to revisit',
      value: topicData.length ? weakTopics.length : '—',
      detail: focusSummary,
      icon: Target,
      tone: 'amber',
    },
  ]

  return (
    <div className="progress-page">
      <header className="progress-page-header">
        <div>
          <div className="progress-page-eyebrow"><TrendingUp size={15} /> Learning analytics</div>
          <h2>Learning Progress</h2>
          <p>See how your quiz results and topic mastery are developing.</p>
        </div>
        <div className="progress-page-note">
          <span><Sparkles size={18} /></span>
          <div><strong>Progress, one quiz at a time</strong><small>Every attempt helps shape your next step.</small></div>
        </div>
      </header>

      <section className="progress-metrics" aria-label="Performance overview">
        {metrics.map(({ label, value, detail, icon: Icon, tone }) => (
          <article className="progress-metric-card" key={label}>
            <div className="progress-metric-top">
              <span className="progress-metric-label">{label}</span>
              <span className={`progress-metric-icon is-${tone}`}><Icon size={18} /></span>
            </div>
            <strong className="progress-metric-value">{value}</strong>
            <span className="progress-metric-detail" title={detail}>{detail}</span>
          </article>
        ))}
      </section>

      <section className="progress-analytics-grid" aria-label="Learning analytics">
        <article className="progress-panel progress-score-panel">
          <div className="progress-panel-heading">
            <span className="progress-panel-icon is-violet"><TrendingUp size={18} /></span>
            <div>
              <h3>Score history</h3>
              <p>Your results across recent quizzes</p>
            </div>
            {chartData.length > 0 && <span className="progress-panel-count">{chartData.length} {chartData.length === 1 ? 'result' : 'results'}</span>}
          </div>

          {chartData.length > 1 ? (
            <div className="progress-score-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 12, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="progress-score-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7856d8" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#7856d8" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--progress-grid)" strokeDasharray="4 6" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--progress-muted)', fontSize: 12 }} tickMargin={12} />
                  <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(value) => `${value}%`} axisLine={false} tickLine={false} tick={{ fill: 'var(--progress-muted)', fontSize: 12 }} width={42} />
                  <Tooltip
                    cursor={{ stroke: '#9a82e6', strokeDasharray: '4 4' }}
                    contentStyle={{ border: '1px solid var(--progress-border)', borderRadius: 14, background: 'var(--progress-tooltip)', boxShadow: '0 12px 30px rgba(32, 27, 55, 0.12)' }}
                    labelStyle={{ color: 'var(--progress-muted)', fontSize: 12, marginBottom: 4 }}
                    itemStyle={{ color: 'var(--progress-ink)', fontWeight: 700 }}
                    formatter={(value) => [`${value}%`, 'Score']}
                  />
                  <Area type="monotone" dataKey="score" stroke="#7856d8" strokeWidth={3} fill="url(#progress-score-fill)" dot={{ r: 4, fill: '#7856d8', stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 6, stroke: '#fff', strokeWidth: 3 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : chartData.length === 1 ? (
            <div className="progress-first-result">
              <div className="progress-score-ring" style={{ '--score-progress': `${Math.max(0, Math.min(100, Number(chartData[0].score) || 0))}%` }}>
                <div><strong>{Number(chartData[0].score) || 0}%</strong><span>latest score</span></div>
              </div>
              <div className="progress-first-result-copy">
                <span className="progress-first-result-badge"><span /> First result recorded</span>
                <h4>A strong start.</h4>
                <p>Complete another quiz to see how your scores change over time.</p>
                {chartData[0].name && <span className="progress-first-result-date">{chartData[0].name}</span>}
              </div>
            </div>
          ) : (
            <div className="progress-empty-state">
              <span className="progress-empty-icon"><Trophy size={21} /></span>
              <h4>Your score story starts here</h4>
              <p>Complete your first quiz to see results and track your growth.</p>
              <Link to="/quiz" className="progress-empty-link">Start a quiz <ArrowRight size={15} /></Link>
            </div>
          )}
        </article>

        <article className="progress-panel progress-topics-panel">
          <div className="progress-panel-heading">
            <span className="progress-panel-icon is-blue"><BrainCircuit size={18} /></span>
            <div>
              <h3>Topic mastery</h3>
              <p>Mastery by learning topic</p>
            </div>
            {topicData.length > 0 && <span className="progress-panel-count">{topicData.length} {topicData.length === 1 ? 'topic' : 'topics'}</span>}
          </div>

          {sortedTopics.length ? (
            <div className="progress-topic-list">
              {sortedTopics.slice(0, 6).map((topic) => {
                const score = Math.max(0, Math.min(100, Number(topic.value) || 0))
                const needsReview = score < 60
                return (
                  <div className="progress-topic-item" key={topic.name}>
                    <div className="progress-topic-heading">
                      <strong title={topic.name}>{topic.name}</strong>
                      <span>{score}%</span>
                    </div>
                    <div className="progress-topic-track" role="progressbar" aria-label={`${topic.name} mastery`} aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
                      <span className={needsReview ? 'is-needs-review' : 'is-on-track'} style={{ width: `${score}%` }} />
                    </div>
                    <span className={`progress-topic-status ${needsReview ? 'is-needs-review' : 'is-on-track'}`}>
                      {needsReview ? 'Needs a little review' : 'On track'}
                    </span>
                  </div>
                )
              })}
              {sortedTopics.length > 6 && <p className="progress-topic-overflow">Showing 6 of {sortedTopics.length} topics</p>}
            </div>
          ) : (
            <div className="progress-empty-state progress-topics-empty">
              <span className="progress-empty-icon is-blue"><Target size={21} /></span>
              <h4>Build your topic map</h4>
              <p>Topic mastery appears here after you complete a quiz.</p>
              <Link to="/quiz" className="progress-empty-link">Explore quizzes <ArrowRight size={15} /></Link>
            </div>
          )}
        </article>
      </section>
    </div>
  )
}

function RecommendationsPage({ recommendations, onRefresh }) {
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    const loadRecommendations = async () => {
      try {
        await onRefresh()
      } catch (loadError) {
        if (active) setError(loadError.message || 'Could not load recommendations.')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadRecommendations()
    return () => {
      active = false
    }
  }, [onRefresh])

  const actOnRecommendation = async (id, action) => {
    if (busyId) return
    try {
      setBusyId(id)
      setError('')
      await updateRecommendationStatus(id, action)
      await onRefresh()
    } catch (actionError) {
      setError(actionError.message || 'Could not update this recommendation.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="recommendations-page space-y-6">
      <SectionHeader title="Study recommendations" description="Focused next steps based on your quiz results and learning goals." />
      <section className="recommendations-overview">
        <div className="recommendations-overview-copy">
          <span className="recommendations-overview-icon"><Target size={19} /></span>
          <div>
            <p className="recommendations-eyebrow">YOUR NEXT STEPS</p>
            <h3>A clear path to keep improving.</h3>
            <p>Accept a recommendation to focus your next study session, or dismiss it if it no longer fits.</p>
          </div>
        </div>
        <div className="recommendations-count">
          <strong>{loading ? '—' : recommendations.length}</strong>
          <span>open recommendations</span>
        </div>
      </section>
      {error && <div role="alert" className="recommendation-error">{error}</div>}
      <div className="recommendation-list">
        {loading ? (
          <div className="recommendation-empty">
            <span className="recommendation-loading-spinner" aria-hidden="true" />
            <strong>Finding your next study steps…</strong>
          </div>
        ) : recommendations.length ? recommendations.map((item) => (
          <article key={item.id} className="recommendation-card">
            <div className="recommendation-card-icon"><Sparkles size={18} /></div>
            <div className="recommendation-card-content">
              <div className="recommendation-card-meta">
                <span>{item.recommendation_type?.replaceAll('_', ' ') || 'Study recommendation'}</span>
                {item.topic && <span>{item.topic}</span>}
              </div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <span className="recommendation-date">Added {formatDate(item.created_at)}</span>
            </div>
            <div className="recommendation-actions">
              <button type="button" onClick={() => actOnRecommendation(item.id, 'accept')} disabled={Boolean(busyId)} className="recommendation-accept-button">
                {busyId === item.id ? 'Saving…' : 'Accept'}
              </button>
              <button type="button" onClick={() => actOnRecommendation(item.id, 'dismiss')} disabled={Boolean(busyId)} className="recommendation-dismiss-button">
                Dismiss
              </button>
            </div>
          </article>
        )) : (
          <div className="recommendation-empty">
            <span className="recommendation-empty-icon"><CheckCircle2 size={23} /></span>
            <p className="recommendation-empty-eyebrow">YOU’RE ON TRACK</p>
            <h3>No recommendations right now</h3>
            <p>Complete a quiz to get a new, personalized study suggestion based on your results.</p>
            <Link to="/tools" className="recommendation-empty-link">Create a study pack <ArrowRight size={15} /></Link>
          </div>
        )}
      </div>
    </div>
  )
}

function ReviewPage() {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const topicCount = new Set(items.map((item) => item.topic).filter(Boolean)).size

  useEffect(() => {
    const loadReview = async () => {
      try {
        setItems(await listIncorrectAnswers())
      } catch (loadError) {
        setError(loadError.message || 'Could not load review history.')
      } finally {
        setLoading(false)
      }
    }

    loadReview()
  }, [])

  return (
    <div className="review-page space-y-6">
      <SectionHeader title="Review center" description="Turn missed questions into focused learning. Revisit the correct answers and explanations at your own pace." />
      <section className="review-overview" aria-label="Review queue summary">
        <div className="review-overview-copy">
          <span className="review-overview-eyebrow"><Sparkles size={14} /> PERSONALIZED REVIEW</span>
          <h3>Build confidence, one answer at a time.</h3>
          <p>Use your recent quiz results to strengthen the concepts that need another look.</p>
        </div>
        <div className="review-overview-stats">
          <div><strong>{loading ? '—' : items.length}</strong><span>questions to revisit</span></div>
          <div><strong>{loading ? '—' : topicCount}</strong><span>topics covered</span></div>
        </div>
      </section>

      {error && <div role="alert" className="review-error">{error}</div>}
      <div className="review-question-list">
        {loading ? (
          <div className="review-loading" role="status">
            <span className="review-loading-mark"><Sparkles size={18} /></span>
            <div><strong>Preparing your review</strong><p>Gathering questions and explanations from your recent quizzes…</p></div>
          </div>
        ) : items.length ? items.map((item, index) => (
          <article key={`${item.questionId || index}-${item.quizId || index}`} className="review-question-card">
            <div className="review-question-meta">
              <span className="review-question-number">QUESTION {String(index + 1).padStart(2, '0')}</span>
              {item.topic && <span className="review-topic-chip"><BookOpen size={13} /> {item.topic}</span>}
              <span className="review-incorrect-chip"><X size={12} /> Needs review</span>
            </div>
            <h3 className="review-question-prompt">{item.prompt}</h3>
            <div className="review-answer-grid">
              <div className="review-answer-card review-answer-wrong">
                <div className="review-answer-heading">
                  <span className="review-answer-icon"><X size={14} /></span>
                  <span>Your answer</span>
                  <span className="review-answer-status">Incorrect</span>
                </div>
                <p>{item.selectedAnswer || 'No answer submitted'}</p>
              </div>
              <div className="review-answer-card review-answer-correct">
                <div className="review-answer-heading">
                  <span className="review-answer-icon"><CheckCircle2 size={14} /></span>
                  <span>Correct answer</span>
                  <span className="review-answer-status">Key concept</span>
                </div>
                <p>{item.correctAnswer}</p>
              </div>
            </div>
            {item.explanation && (
              <div className="review-explanation">
                <span className="review-explanation-icon"><Sparkles size={15} /></span>
                <div><strong>Why this is correct</strong><p>{item.explanation}</p></div>
              </div>
            )}
          </article>
        )) : (
          <div className="review-empty-state">
            <span className="review-empty-icon"><CheckCircle2 size={24} /></span>
            <h3>You’re all caught up</h3>
            <p>There are no incorrect answers to review right now. New items will appear here after a quiz.</p>
            <Link to="/quiz" className="review-empty-link">Go to quizzes <ArrowRight size={15} /></Link>
          </div>
        )}
      </div>
    </div>
  )
}

function ProfilePage({ user, overview, onDeleteAccount }) {
  const [fullName, setFullName] = useState(user.fullName)
  const [savedFullName, setSavedFullName] = useState(user.fullName)
  const [preferredDifficulty, setPreferredDifficulty] = useState(() => getPreferredDifficulty(user.id))
  const [savingProfile, setSavingProfile] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteAccountError, setDeleteAccountError] = useState('')
  const [sendingReset, setSendingReset] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [securityMessage, setSecurityMessage] = useState('')
  const [securityError, setSecurityError] = useState('')
  const [preferenceNotice, setPreferenceNotice] = useState('')
  const [preferenceError, setPreferenceError] = useState('')
  const isNameDirty = fullName.trim() !== savedFullName.trim()
  const studyStreak = overview.studyStreak || 0
  const completedQuizzes = overview.totalAttempts || 0

  const saveProfile = async (event) => {
    event.preventDefault()
    const nextFullName = fullName.trim()
    if (!nextFullName) {
      setError('Enter your name before saving.')
      setMessage('')
      return
    }

    if (!isNameDirty) return

    setSavingProfile(true)
    setMessage('')
    setError('')
    try {
      await updateProfileName(nextFullName)
      setFullName(nextFullName)
      setSavedFullName(nextFullName)
      setMessage('Your profile changes have been saved.')
    } catch (saveError) {
      setError(saveError.message || 'Could not update your profile.')
    } finally {
      setSavingProfile(false)
    }
  }

  const requestPasswordReset = async () => {
    setSendingReset(true)
    setSecurityMessage('')
    setSecurityError('')
    try {
      await sendPasswordReset(user.email)
      setSecurityMessage('Password reset instructions were sent to your email.')
    } catch (resetError) {
      setSecurityError(resetError.message || 'Could not send the password reset email.')
    } finally {
      setSendingReset(false)
    }
  }

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm(
      'Permanently delete your PalDo account? This also deletes your uploaded PDFs, study materials, quizzes, progress, and other associated data. This cannot be undone.',
    )
    if (!confirmed) return

    setDeletingAccount(true)
    setDeleteAccountError('')
    try {
      await onDeleteAccount()
    } catch (deleteError) {
      setDeleteAccountError(deleteError.message || 'Could not delete your account.')
    } finally {
      setDeletingAccount(false)
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader title="Account settings" description="Manage your personal information, sign-in security, and quiz preferences." />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
        <div className="space-y-6">
          <form onSubmit={saveProfile} className="settings-card">
            <div className="settings-section-heading">
              <div className="settings-heading-icon"><UserRound size={18} /></div>
              <div>
                <h3>Personal information</h3>
                <p>Update the name displayed across your PalDo workspace.</p>
              </div>
            </div>

            <div className="settings-account-summary">
              <div className="settings-avatar">{(fullName.trim() || user.email || 'S').charAt(0).toUpperCase()}</div>
              <div className="min-w-0">
                <p className="truncate font-semibold">{fullName || 'Student account'}</p>
                <p className="truncate text-sm text-slate-500">{user.email}</p>
              </div>
              <span className="settings-account-badge"><CheckCircle2 size={13} /> Signed in</span>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <label className="settings-field">
                <span>Full name</span>
                <input
                  value={fullName}
                  onChange={(event) => {
                    setFullName(event.target.value)
                    setMessage('')
                    setError('')
                  }}
                  maxLength={100}
                  autoComplete="name"
                  required
                />
              </label>
              <label className="settings-field">
                <span>Email address</span>
                <input value={user.email || ''} type="email" autoComplete="email" readOnly aria-describedby="email-settings-hint" />
              </label>
            </div>
            <p id="email-settings-hint" className="settings-field-hint">Email address changes are managed by your sign-in provider.</p>

            <div className="settings-form-footer">
              <p className="text-xs text-slate-500">{isNameDirty ? 'You have unsaved changes.' : 'Your profile is up to date.'}</p>
              <button type="submit" disabled={savingProfile || !isNameDirty} className="settings-primary-button">
                <Save size={15} /> {savingProfile ? 'Saving…' : 'Save changes'}
              </button>
            </div>
            {message && <p role="status" className="settings-feedback settings-feedback-success">{message}</p>}
            {error && <p role="alert" className="settings-feedback settings-feedback-error">{error}</p>}
          </form>

          <section className="settings-card settings-security-card">
            <div>
              <h3>Password & sign-in</h3>
              <p>Request a secure password reset link for <strong>{user.email}</strong>.</p>
            </div>
            <button type="button" onClick={requestPasswordReset} disabled={sendingReset || !user.email} className="settings-secondary-button">
              {sendingReset ? 'Sending link…' : 'Send password reset link'}
            </button>
            {securityMessage && <p role="status" className="settings-feedback settings-feedback-success">{securityMessage}</p>}
            {securityError && <p role="alert" className="settings-feedback settings-feedback-error">{securityError}</p>}
          </section>

          <section className="settings-card settings-danger-card">
            <div>
              <h3>Delete account</h3>
              <p>Permanently remove your account and all associated learning data. This action cannot be undone.</p>
            </div>
            <button type="button" onClick={handleDeleteAccount} disabled={deletingAccount} className="settings-danger-button">
              <Trash2 size={15} /> {deletingAccount ? 'Deleting account…' : 'Delete account'}
            </button>
            {deleteAccountError && <p role="alert" className="settings-feedback settings-feedback-error">{deleteAccountError}</p>}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="settings-card">
            <div className="settings-section-heading">
              <div className="settings-heading-icon"><Target size={18} /></div>
              <div>
                <h3>Study preferences</h3>
                <p>Set the default difficulty for new quizzes.</p>
              </div>
            </div>
            <label className="settings-field">
              <span>Default quiz difficulty</span>
              <select
                value={preferredDifficulty}
                onChange={(event) => {
                  const nextDifficulty = event.target.value
                  try {
                    localStorage.setItem(`paldo-difficulty:${user.id}`, nextDifficulty)
                    setPreferredDifficulty(nextDifficulty)
                    setPreferenceNotice('Preference saved and ready for your next quiz.')
                    setPreferenceError('')
                  } catch (saveError) {
                    setPreferenceNotice('')
                    setPreferenceError(saveError.message || 'Could not save your quiz preference in this browser.')
                  }
                }}
              >
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </label>
            <p className="settings-field-hint">This preference is saved in this browser and applied to new study packs.</p>
            {preferenceNotice && <p role="status" className="settings-feedback settings-feedback-success">{preferenceNotice}</p>}
            {preferenceError && <p role="alert" className="settings-feedback settings-feedback-error">{preferenceError}</p>}
          </section>

          <section className="settings-card">
            <div className="settings-section-heading">
              <div className="settings-heading-icon settings-heading-icon-blue"><GraduationCap size={18} /></div>
              <div>
                <h3>Learning snapshot</h3>
                <p>A quick look at your study activity.</p>
              </div>
            </div>
            <div className="settings-snapshot-grid">
              <div>
                <span>Study streak</span>
                <strong>{studyStreak} {studyStreak === 1 ? 'day' : 'days'}</strong>
              </div>
              <div>
                <span>Quizzes completed</span>
                <strong>{completedQuizzes}</strong>
              </div>
              <div>
                <span>Average score</span>
                <strong>{overview.averageScore || 0}%</strong>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

function SectionHeader({ title, description }) {
  return (
    <div className="app-section-header flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{title}</h2>
        <p className="text-sm text-slate-500">{description}</p>
      </div>
    </div>
  )
}

function FeatureChip({ title, detail }) {
  return (
    <div className="auth-feature-card">
      <span className="auth-feature-spark"><Sparkles size={14} /></span>
      <p className="font-semibold text-slate-800">{title}</p>
      <p className="mt-1 text-sm leading-5 text-slate-500">{detail}</p>
    </div>
  )
}

function InputField({ label, name, type = 'text', value, onChange, placeholder, autoComplete, required = false }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>
      <input
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        className="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
      />
    </label>
  )
}

function NavItem({ to, icon: Icon, label, onClick, variant }) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      aria-label={variant === 'sidebar' ? label : undefined}
      data-tooltip={variant === 'sidebar' ? label : undefined}
      className={({ isActive }) => variant === 'sidebar'
        ? `sidebar-icon-link${isActive ? ' is-active' : ''}`
        : `flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${isActive ? 'bg-violet-600 text-white shadow-lg shadow-violet-500/20' : 'text-slate-600 hover:bg-violet-50 dark:text-slate-300 dark:hover:bg-slate-800'}`}
    >
      <Icon size={18} />
      {variant !== 'sidebar' && label}
    </NavLink>
  )
}

function formatDate(value) {
  if (!value) return 'Recently'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Recently'
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function CompassIcon(props) {
  return <GraduationCap {...props} />
}

export default App
