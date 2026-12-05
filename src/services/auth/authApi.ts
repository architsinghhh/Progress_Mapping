export type AuthUser = {
  email: string
  username: string
  role: 'admin' | 'viewer'
}

type AuthResponse = {
  user?: AuthUser | null
  error?: string
}

async function parse(res: Response): Promise<AuthResponse> {
  try {
    return (await res.json()) as AuthResponse
  } catch {
    return { error: 'Invalid response from auth server.' }
  }
}

/** `bypass` = Worker auth not configured (local Vite without secrets). */
export type MeResult = AuthUser | null | 'bypass'

export async function fetchMe(): Promise<MeResult> {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' })
    const ct = res.headers.get('content-type') ?? ''
    // Vite SPA fallback (no Worker) returns HTML for /api/* → local bypass.
    if (ct.includes('text/html')) return 'bypass'
    if (res.status === 401) return null
    const data = await parse(res)
    if (!res.ok) return null
    return data.user ?? null
  } catch {
    // Network / no proxy → local bypass so `npm run dev` still works.
    return 'bypass'
  }
}

export async function login(idOrEmail: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: idOrEmail, password }),
  })
  const data = await parse(res)
  if (!res.ok || !data.user) throw new Error(data.error ?? 'Login failed.')
  return data.user
}

export async function register(opts: {
  email: string
  username: string
  password: string
}): Promise<AuthUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  })
  const data = await parse(res)
  if (!res.ok || !data.user) throw new Error(data.error ?? 'Registration failed.')
  return data.user
}

export async function logout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
}
