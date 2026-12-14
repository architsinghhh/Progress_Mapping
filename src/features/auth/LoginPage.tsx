import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { KeyRound, X } from 'lucide-react'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import { AJNHAWK_COMPANY_NAME, AJNHAWK_TAGLINE } from '@/shared/lib/branding'
import { useAuth } from '@/features/auth/AuthContext'

const DEMO_USER = 'ajnhawk'
const DEMO_PASS = 'ajnhawk'

export function LoginPage() {
  const { user, loading, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from || '/'

  const [idOrEmail, setIdOrEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showDemoToast, setShowDemoToast] = useState(false)

  useEffect(() => {
    const show = window.setTimeout(() => setShowDemoToast(true), 450)
    return () => window.clearTimeout(show)
  }, [])

  if (!loading && user) {
    return <Navigate to={from} replace />
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await login(idOrEmail.trim(), password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  const fillDemo = () => {
    setIdOrEmail(DEMO_USER)
    setPassword(DEMO_PASS)
    setShowDemoToast(false)
  }

  return (
    <div className="login-shell">
      <div className="login-shell__atmosphere" aria-hidden>
        <div className="login-shell__wash" />
        <div className="login-shell__topo" />
        <div className="login-shell__beam" />
        <svg className="login-shell__spark" viewBox="0 0 120 48" fill="none">
          <path
            d="M4 36 L22 14 L40 28 L58 8 L76 30 L94 12 L116 34"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="94" cy="12" r="3.2" fill="currentColor" />
        </svg>
      </div>

      <div className="login-shell__layout">
        <motion.section
          className="login-brand"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        >
          <AjnhawkLogo size="lg" className="login-brand__logo" />
          <p className="login-brand__eyebrow">{AJNHAWK_COMPANY_NAME}</p>
          <h1 className="login-brand__title">
            Construction
            <span>progress,</span>
            clearly mapped.
          </h1>
          <p className="login-brand__sub">{AJNHAWK_TAGLINE}</p>
        </motion.section>

        <motion.section
          className="login-panel"
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="login-panel__head">
            <h2>Welcome back</h2>
            <p>Sign in with your email or ID. Access is invite-only via your admin.</p>
          </div>

          <form className="login-form" onSubmit={(e) => void onSubmit(e)}>
            <label className="auth-field">
              <span>Email or ID</span>
              <input
                autoComplete="username"
                value={idOrEmail}
                onChange={(e) => setIdOrEmail(e.target.value)}
                placeholder="Email or ID"
                required
              />
            </label>

            <label className="auth-field">
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </label>

            {error ? <p className="login-form__error">{error}</p> : null}

            <button type="submit" className="auth-submit" disabled={busy || loading}>
              {busy ? 'Please wait…' : 'Enter workspace'}
            </button>
          </form>
        </motion.section>
      </div>

      <AnimatePresence>
        {showDemoToast ? (
          <motion.aside
            className="login-demo-toast"
            role="status"
            aria-live="polite"
            aria-label="Demo login credentials"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="login-demo-toast__icon" aria-hidden>
              <KeyRound className="size-4" />
            </div>
            <div className="login-demo-toast__body">
              <p className="login-demo-toast__title">Demo access</p>
              <p className="login-demo-toast__copy">
                Suryam sites · <code>{DEMO_USER}</code> / <code>{DEMO_PASS}</code>
              </p>
              <button type="button" className="login-demo-toast__fill" onClick={fillDemo}>
                Use these credentials
              </button>
            </div>
            <button
              type="button"
              className="login-demo-toast__close"
              aria-label="Dismiss demo credentials"
              onClick={() => setShowDemoToast(false)}
            >
              <X className="size-3.5" />
            </button>
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
