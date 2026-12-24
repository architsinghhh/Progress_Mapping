import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Mail, Phone } from 'lucide-react'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import {
  AJNHAWK_CONTACT_EMAIL,
  AJNHAWK_CONTACT_LABEL,
  AJNHAWK_CONTACT_PHONES,
  AJNHAWK_PRODUCT_NAME,
  AJNHAWK_TAGLINE,
} from '@/shared/lib/branding'
import { useAuth } from '@/features/auth/AuthContext'

const ease = [0.22, 1, 0.36, 1] as const

export function LoginPage() {
  const { user, loading, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from || '/'

  const [idOrEmail, setIdOrEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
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
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease }}
        >
          {/* Logo artwork already includes the Ajnhawk wordmark — no second label. */}
          <AjnhawkLogo size="lg" className="login-brand__logo" />
          <p className="login-brand__product">{AJNHAWK_PRODUCT_NAME}</p>
          <h1 className="login-brand__title">
            Construction progress,
            <span>clearly mapped.</span>
          </h1>
          <p className="login-brand__sub">{AJNHAWK_TAGLINE}</p>
        </motion.section>

        <motion.section
          className="login-panel"
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, delay: 0.1, ease }}
        >
          <div className="login-panel__head">
            <p className="login-panel__eyebrow">{AJNHAWK_PRODUCT_NAME}</p>
            <h2>Sign in</h2>
            <p>Enter with your email or ID. Access is invite-only.</p>
          </div>

          <form
            className="login-form"
            onSubmit={(e) => void onSubmit(e)}
          >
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

            {error ? (
              <motion.p
                className="login-form__error"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
              >
                {error}
              </motion.p>
            ) : null}

            <button type="submit" className="auth-submit" disabled={busy || loading}>
              {busy ? 'Please wait…' : 'Enter workspace'}
            </button>
          </form>

          <div className="login-contact">
            <p className="login-contact__title">{AJNHAWK_CONTACT_LABEL}</p>
            <p className="login-contact__lead">
              Demo access, project onboarding, or sales publishing — reach the Ajnhawk team.
            </p>
            <div className="login-contact__links">
              <a href={`mailto:${AJNHAWK_CONTACT_EMAIL}`} className="login-contact__link">
                <Mail className="size-3.5 shrink-0" aria-hidden />
                {AJNHAWK_CONTACT_EMAIL}
              </a>
              {AJNHAWK_CONTACT_PHONES.map((phone) => (
                <a
                  key={phone}
                  href={`tel:${phone.replace(/\s+/g, '')}`}
                  className="login-contact__link"
                >
                  <Phone className="size-3.5 shrink-0" aria-hidden />
                  {phone}
                </a>
              ))}
            </div>
          </div>
        </motion.section>
      </div>

    </div>
  )
}
