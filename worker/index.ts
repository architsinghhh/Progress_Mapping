import { hashPassword, signJwt, verifyJwt, verifyPassword } from './authCrypto'
import { getDb, usersCollection, type AuthUserDoc } from './db'

export type Env = {
  ASSETS: Fetcher
  MONGODB_URI: string
  JWT_SECRET: string
  /** When "true", anyone can register. Otherwise only the first user may register. */
  ALLOW_PUBLIC_REGISTER?: string
}

const COOKIE = 'pm_session'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/api/auth')) {
      try {
        return await handleAuth(request, env, url)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Auth error'
        console.error('[auth]', message)
        return json({ error: message }, 500)
      }
    }

    return env.ASSETS.fetch(request)
  },
}

async function handleAuth(request: Request, env: Env, url: URL): Promise<Response> {
  if (!env.MONGODB_URI?.trim() || !env.JWT_SECRET?.trim()) {
    return json(
      {
        error:
          'Auth is not configured. Set MONGODB_URI and JWT_SECRET Worker secrets.',
      },
      503,
    )
  }

  const path = url.pathname.replace(/\/+$/, '') || '/'

  if (path === '/api/auth/me' && request.method === 'GET') {
    const user = await userFromCookie(request, env)
    if (!user) return json({ user: null }, 401)
    return json({ user: publicUser(user) })
  }

  if (path === '/api/auth/logout' && request.method === 'POST') {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': clearSessionCookie(request),
      },
    })
  }

  if (path === '/api/auth/login' && request.method === 'POST') {
    const body = await readJson(request)
    const id = String(body.email ?? body.username ?? body.id ?? '')
      .trim()
      .toLowerCase()
    const password = String(body.password ?? '')
    if (!id || !password) return json({ error: 'Email/ID and password are required.' }, 400)

    const db = await getDb(env.MONGODB_URI)
    const users = usersCollection(db)
    const doc = await users.findOne({
      $or: [{ email: id }, { username: id }],
    })
    if (!doc) return json({ error: 'Invalid email/ID or password.' }, 401)

    const ok = await verifyPassword(password, doc.passwordSalt, doc.passwordHash)
    if (!ok) return json({ error: 'Invalid email/ID or password.' }, 401)

    const token = await signJwt(
      { sub: doc.email, username: doc.username, role: doc.role },
      env.JWT_SECRET,
      COOKIE_MAX_AGE,
    )
    return new Response(JSON.stringify({ user: publicUser(doc) }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': sessionCookie(token, request),
      },
    })
  }

  if (path === '/api/auth/register' && request.method === 'POST') {
    const body = await readJson(request)
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase()
    const username = String(body.username ?? body.id ?? '')
      .trim()
      .toLowerCase()
    const password = String(body.password ?? '')

    if (!email || !email.includes('@')) return json({ error: 'Valid email is required.' }, 400)
    if (!username || username.length < 2) {
      return json({ error: 'Username / ID must be at least 2 characters.' }, 400)
    }
    if (password.length < 8) return json({ error: 'Password must be at least 8 characters.' }, 400)

    const db = await getDb(env.MONGODB_URI)
    const users = usersCollection(db)
    const count = await users.countDocuments()
    const allowPublic = env.ALLOW_PUBLIC_REGISTER === 'true'
    if (count > 0 && !allowPublic) {
      return json(
        {
          error:
            'Public registration is closed. Ask an admin to create an account, or set ALLOW_PUBLIC_REGISTER=true.',
        },
        403,
      )
    }

    const existing = await users.findOne({
      $or: [{ email }, { username }],
    })
    if (existing) return json({ error: 'Email or username already registered.' }, 409)

    const { salt, hash } = await hashPassword(password)
    const doc: AuthUserDoc = {
      email,
      username,
      passwordHash: hash,
      passwordSalt: salt,
      role: count === 0 ? 'admin' : 'viewer',
      createdAt: new Date().toISOString(),
    }
    await users.insertOne(doc)

    const token = await signJwt(
      { sub: doc.email, username: doc.username, role: doc.role },
      env.JWT_SECRET,
      COOKIE_MAX_AGE,
    )
    return new Response(JSON.stringify({ user: publicUser(doc) }), {
      status: 201,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': sessionCookie(token, request),
      },
    })
  }

  return json({ error: 'Not found' }, 404)
}

async function userFromCookie(request: Request, env: Env): Promise<AuthUserDoc | null> {
  const token = readCookie(request, COOKIE)
  if (!token) return null
  const payload = await verifyJwt(token, env.JWT_SECRET)
  if (!payload || typeof payload.sub !== 'string') return null

  const db = await getDb(env.MONGODB_URI)
  const users = usersCollection(db)
  return users.findOne({ email: payload.sub.toLowerCase() })
}

function publicUser(doc: AuthUserDoc) {
  return {
    email: doc.email,
    username: doc.username,
    role: doc.role,
  }
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    return (await request.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get('Cookie')
  if (!raw) return null
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

function sessionCookie(token: string, request: Request): string {
  const secure = new URL(request.url).protocol === 'https:'
  return [
    `${COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${COOKIE_MAX_AGE}`,
    secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')
}

function clearSessionCookie(request: Request): string {
  const secure = new URL(request.url).protocol === 'https:'
  return [
    `${COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')
}
