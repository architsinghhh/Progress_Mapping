import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  fetchMe,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  type AuthUser,
} from '@/services/auth/authApi'

type AuthState = {
  user: AuthUser | null
  /** True when /api/auth is unavailable (local Vite) — app stays open. */
  bypass: boolean
  loading: boolean
  login: (idOrEmail: string, password: string) => Promise<void>
  register: (email: string, username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [bypass, setBypass] = useState(false)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const me = await fetchMe()
      if (me === 'bypass') {
        setBypass(true)
        setUser(null)
      } else {
        setBypass(false)
        setUser(me)
      }
    } catch {
      setBypass(true)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const login = useCallback(async (idOrEmail: string, password: string) => {
    const next = await apiLogin(idOrEmail, password)
    setUser(next)
  }, [])

  const register = useCallback(async (email: string, username: string, password: string) => {
    const next = await apiRegister({ email, username, password })
    setUser(next)
  }, [])

  const logout = useCallback(async () => {
    await apiLogout()
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({ user, bypass, loading, login, register, logout, refresh }),
    [user, bypass, loading, login, register, logout, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
