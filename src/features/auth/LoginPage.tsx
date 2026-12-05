import { useMemo, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import { useAuth } from '@/features/auth/AuthContext'

export function LoginPage() {
  const { user, loading, login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from || '/'

  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [idOrEmail, setIdOrEmail] = useState('')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const title = useMemo(
    () => (mode === 'login' ? 'Sign in' : 'Create account'),
    [mode],
  )

  if (!loading && user) {
    return <Navigate to={from} replace />
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      if (mode === 'login') {
        await login(idOrEmail.trim(), password)
      } else {
        await register(email.trim(), username.trim(), password)
      }
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-bg relative min-h-screen">
      <div className="app-bg__grid" aria-hidden />
      <div className="app-bg__orb app-bg__orb--a" aria-hidden />
      <div className="app-bg__orb app-bg__orb--b" aria-hidden />

      <div className="relative z-[1] mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
        <div className="auth-card">
          <div className="mb-6 flex items-center gap-3">
            <AjnhawkLogo size="md" />
            <div>
              <p className="badge">Progress Intelligence</p>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900">{title}</h1>
            </div>
          </div>

          <form className="flex flex-col gap-3" onSubmit={(e) => void onSubmit(e)}>
            {mode === 'login' ? (
              <label className="auth-field">
                <span>Email or ID</span>
                <input
                  autoComplete="username"
                  value={idOrEmail}
                  onChange={(e) => setIdOrEmail(e.target.value)}
                  placeholder="you@company.com or your-id"
                  required
                />
              </label>
            ) : (
              <>
                <label className="auth-field">
                  <span>Email</span>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    required
                  />
                </label>
                <label className="auth-field">
                  <span>Username / ID</span>
                  <input
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="partner01"
                    required
                    minLength={2}
                  />
                </label>
              </>
            )}

            <label className="auth-field">
              <span>Password</span>
              <input
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={mode === 'register' ? 8 : 1}
              />
            </label>

            {error ? <p className="text-sm font-semibold text-rose-600">{error}</p> : null}

            <button type="submit" className="auth-submit" disabled={busy || loading}>
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-500">
            {mode === 'login' ? (
              <>
                First time?{' '}
                <button
                  type="button"
                  className="font-semibold text-sky-700 hover:underline"
                  onClick={() => {
                    setMode('register')
                    setError(null)
                  }}
                >
                  Create the first admin account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  className="font-semibold text-sky-700 hover:underline"
                  onClick={() => {
                    setMode('login')
                    setError(null)
                  }}
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  )
}
