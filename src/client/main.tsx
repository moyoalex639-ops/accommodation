import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '../shared/types'
import { api, errorMessage } from './api'
import { Footer, Header, PageLoader, Redirect } from './components'
import { AppContext, type ToastTone } from './context'
import { AgentDashboard } from './pages/AgentDashboard'
import { AdminDashboard } from './pages/AdminDashboard'
import { Auth, PasswordReset } from './pages/Auth'
import { Dashboard } from './pages/Dashboard'
import { Home } from './pages/Home'
import { PrivacyNotice, TermsOfUse } from './pages/Legal'
import { ListingDetail } from './pages/ListingDetail'
import { NotFound, Welcome } from './pages/Welcome'
import './style.css'

type ToastItem = { id: string; message: string; tone: ToastTone }

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [pendingSignupPhone, setPendingSignupPhone] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [path, setPath] = useState(location.pathname + location.search)
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const toast = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    setToasts((previous) => [...previous.slice(-2), { id, message, tone }])
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((item) => item.id !== id))
    }, 4500)
  }, [])

  const refreshSession = useCallback(async () => {
    const current = await api<Session>('/api/session')
    setSession(current)
    return current
  }, [])

  useEffect(() => {
    let live = true
    api<Session>('/api/session')
      .then((current) => {
        if (!live) return
        setSession(current)
        setLoadError('')
      })
      .catch((error) => {
        if (live) setLoadError(errorMessage(error))
      })
      .finally(() => {
        if (live) setLoaded(true)
      })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    const onPop = () => setPath(location.pathname + location.search)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (options?.replace) window.history.replaceState(null, '', to)
    else window.history.pushState(null, '', to)
    setPath(location.pathname + location.search)
    window.scrollTo(0, 0)
  }, [])

  const switchDemo = useCallback(
    async (identity: 'student' | 'agent') => {
      await api('/api/demo/identity', {
        method: 'POST',
        body: JSON.stringify({ identity }),
      })
      await refreshSession()
    },
    [refreshSession],
  )

  const profile = session?.profile ?? null

  function route() {
    const [rawPathname] = path.split('?')
    const pathname =
      rawPathname.length > 1 && rawPathname.endsWith('/')
        ? rawPathname.slice(0, -1)
        : rawPathname

    if (pathname === '/') return <Home />

    if (pathname.startsWith('/listings/')) {
      const rawId = pathname.slice('/listings/'.length)
      if (!rawId) return <NotFound />
      let id = rawId
      try {
        id = decodeURIComponent(rawId)
      } catch {
        // Keep the raw value; the API will return "not found".
      }
      return <ListingDetail key={id} id={id} />
    }

    if (pathname === '/login') return <Auth key={path} mode="login" />

    if (pathname === '/signup') return <Auth key={path} mode="signup" />

    if (pathname === '/forgot-password')
      return <PasswordReset key={path} mode="request" />

    if (pathname === '/reset-password')
      return <PasswordReset key={path} mode="reset" />

    if (pathname === '/privacy') return <PrivacyNotice />

    if (pathname === '/terms') return <TermsOfUse />

    if (pathname === '/welcome') return <Welcome key={path} />

    if (pathname === '/dashboard') {
      if (!profile) return <Welcome key={path} />
      if (profile.role === 'admin') return <Redirect to="/admin" />
      if (profile.role === 'agent') return <Redirect to="/agent" />
      return <Dashboard profile={profile} />
    }

    if (pathname === '/agent') {
      if (!profile) return <Welcome key={path} />
      if (profile.role === 'admin') return <Redirect to="/admin" />
      if (profile.role === 'student') return <Redirect to="/dashboard" />
      return <AgentDashboard profile={profile} />
    }

    if (pathname === '/admin') {
      if (!profile) return <Welcome key={path} />
      if (profile.role !== 'admin') return <NotFound />
      return <AdminDashboard />
    }

    return <NotFound />
  }

  let content
  if (!loaded) {
    content = (
      <div className="container page-pad">
        <PageLoader label="Opening CampusKey…" />
      </div>
    )
  } else if (loadError) {
    content = (
      <div className="container page-pad narrow">
        <div className="error-panel" role="alert">
          <h2>We could not open CampusKey.</h2>
          <p>{loadError}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </div>
      </div>
    )
  } else {
    content = route()
  }

  return (
    <AppContext.Provider
      value={{
        session,
        profile,
        path,
        navigate,
        refreshSession,
        pendingSignupPhone,
        setPendingSignupPhone,
        switchDemo,
        toast,
      }}
    >
      <Header />
      <main id="main-content">{content}</main>
      <Footer />
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((item) => (
          <div key={item.id} className={`toast toast-${item.tone}`} role="status">
            <span className="toast-dot" aria-hidden="true" />
            <span>{item.message}</span>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
