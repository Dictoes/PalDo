import React, { lazy, Suspense } from 'react';
import SharedStudy from './pages/SharedStudy';
import InfoPage from './pages/InfoPage';
import AuthProvider from './context/AuthContext';
import { HashRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import Dashboard from './pages/Dashboard';
import Schedule from './pages/Schedule';
const PDFLibrary = lazy(() => import('./pages/PDFLibrary'));
const PDFViewer = lazy(() => import('./pages/PDFViewer'));
import Notes from './pages/Notes';
import Settings from './pages/Settings';
import Flashcards from './pages/Flashcards'; import Quiz from './pages/Quiz';

class PageErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('PalDo page failed to render.', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      const message = this.state.error instanceof Error
        ? this.state.error.message
        : 'An unexpected error occurred.';

      return (
        <main className="app-error-page" role="alert">
          <section className="app-error-card">
            <h1>This page couldn’t load</h1>
            <p>{message}</p>
            <p>Your saved study data has not been deleted.</p>
            <div className="app-error-actions">
              <button className="btn btn-primary" type="button" onClick={() => window.location.reload()}>
                Reload PalDo
              </button>
              <Link className="btn btn-secondary" to="/">
                Go to dashboard
              </Link>
            </div>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

function RouteErrorBoundary({ children }) {
  const location = useLocation();
  return <PageErrorBoundary key={location.pathname}>{children}</PageErrorBoundary>;
}

function Workspace() {
  return (
    <AuthProvider><AppProvider>
        <Suspense fallback={<div className="page-content" role="status">Loading your workspace…</div>}><Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/pdfs" element={<PDFLibrary />} />
          <Route path="/pdfs/:id" element={<PDFViewer />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/flashcards" element={<Flashcards />} /><Route path="/quiz" element={<Quiz />} />
          <Route path="*" element={<Dashboard />} />
        </Routes></Suspense>
    </AppProvider></AuthProvider>
  );
}

export default function App() {
  return <HashRouter><RouteErrorBoundary><Routes><Route path="/share/:shareId" element={<SharedStudy />} /><Route path="/guide" element={<InfoPage />} /><Route path="/privacy" element={<InfoPage privacy />} /><Route path="/terms" element={<InfoPage terms />} /><Route path="*" element={<Workspace />} /></Routes></RouteErrorBoundary></HashRouter>;
}
