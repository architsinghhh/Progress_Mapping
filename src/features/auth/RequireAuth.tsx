import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext'

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, bypass, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="app-bg flex min-h-screen items-center justify-center">
        <p className="text-sm font-semibold text-slate-500">Checking session…</p>
      </div>
    )
  }

  if (bypass) return children

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return children
}
