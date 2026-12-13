import { signJwt, verifyJwt, verifyPassword } from './authCrypto'
import { getDb, usersCollection, type AuthUserDoc } from './db'

export type Env = {
  ASSETS: Fetcher
  MONGODB_URI: string
  JWT_SECRET: string
  /** Set to "0" to disable built-in ajnhawk demo login. */
  ALLOW_DEMO_LOGIN?: string
}

const COOKIE = 'pm_session'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7

/**
 * Demo-stage fallback when Atlas user insert fails / mismatches.
 * Disable later with Worker secret ALLOW_DEMO_LOGIN=0.
 */
const DEMO_LOGIN = {
  username: 'ajnhawk',
  password: 'ajnhawk',
  email: 'ajnhawk@demo.local',
  role: 'viewer' as const,
  builderIds: ['bld_suryam'] as string[],
}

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

    if (url.pathname.startsWith('/Projects/')) {
      try {
        const gate = await gateProjectAsset(request, env, url)
        if (gate) return gate
        // Serve from assets with long browser cache — models/orthos/DEMs are immutable by filename.
        const assetRes = await env.ASSETS.fetch(request)
        return withCacheHeaders(assetRes, url.pathname)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Asset gate error'
        console.error('[assets]', message)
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

    let doc: AuthUserDoc | null = null
    try {
      const db = await getDb(env.MONGODB_URI)
      const users = usersCollection(db)
      // Match email/username case-insensitively (Atlas inserts are easy to mistype).
      const idRe = new RegExp(`^${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
      const found = await users.findOne({
        $or: [{ email: id }, { username: id }, { email: idRe }, { username: idRe }],
      })
      if (found) {
        const salt = String(found.passwordSalt ?? '').trim()
        const hash = String(found.passwordHash ?? '').trim()
        if (salt && hash && (await verifyPassword(password, salt, hash))) {
          doc = found
        }
      }
    } catch (err) {
      console.error('[auth] mongo login lookup failed', err)
    }

    // Demo fallback — works even when Atlas user is missing or hash was pasted wrong.
    if (!doc && demoLoginAllowed(env) && isDemoCredentials(id, password)) {
      doc = demoUserDoc()
    }

    if (!doc) return json({ error: 'Invalid email/ID or password.' }, 401)

    const token = await signJwt(sessionClaims(doc), env.JWT_SECRET, COOKIE_MAX_AGE)
    return new Response(JSON.stringify({ user: publicUser(doc) }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': sessionCookie(token, request),
      },
    })
  }

  if (path === '/api/auth/register') {
    return json(
      { error: 'Registration is disabled. Add users in MongoDB Atlas only.' },
      403,
    )
  }

  return json({ error: 'Not found' }, 404)
}

async function userFromCookie(
  request: Request,
  env: Env,
  opts?: { /** Skip Atlas — use JWT only (asset gate; avoids Mongo RTT per GLB/ortho). */ jwtOnly?: boolean },
): Promise<AuthUserDoc | null> {
  const token = readCookie(request, COOKIE)
  if (!token) return null
  const payload = await verifyJwt(token, env.JWT_SECRET)
  if (!payload || typeof payload.sub !== 'string') return null

  const fromClaims = userFromClaims(payload)
  if (opts?.jwtOnly) return fromClaims

  try {
    const db = await getDb(env.MONGODB_URI)
    const users = usersCollection(db)
    const fromDb = await users.findOne({ email: payload.sub.toLowerCase() })
    if (fromDb) return fromDb
  } catch (err) {
    console.error('[auth] mongo session lookup failed', err)
  }

  // Fall back to JWT claims (demo login / Atlas user deleted mid-session).
  return fromClaims
}

function sessionClaims(doc: AuthUserDoc): Record<string, unknown> {
  return {
    sub: doc.email,
    username: doc.username,
    role: doc.role,
    builderIds: Array.isArray(doc.builderIds) ? doc.builderIds : [],
  }
}

function userFromClaims(payload: Record<string, unknown>): AuthUserDoc | null {
  const email = typeof payload.sub === 'string' ? payload.sub : ''
  const username = typeof payload.username === 'string' ? payload.username : ''
  const role = payload.role === 'admin' ? 'admin' : 'viewer'
  if (!email || !username) return null
  const builderIds = Array.isArray(payload.builderIds)
    ? payload.builderIds.filter((x): x is string => typeof x === 'string')
    : undefined
  return {
    email,
    username,
    passwordHash: '',
    passwordSalt: '',
    role,
    builderIds,
    createdAt: new Date(0).toISOString(),
  }
}

function demoLoginAllowed(env: Env): boolean {
  const flag = env.ALLOW_DEMO_LOGIN
  if (flag == null || flag === '') return true
  return !['0', 'false', 'no', 'off'].includes(flag.trim().toLowerCase())
}

function isDemoCredentials(id: string, password: string): boolean {
  return (
    (id === DEMO_LOGIN.username || id === DEMO_LOGIN.email) &&
    password === DEMO_LOGIN.password
  )
}

function demoUserDoc(): AuthUserDoc {
  return {
    email: DEMO_LOGIN.email,
    username: DEMO_LOGIN.username,
    passwordHash: '',
    passwordSalt: '',
    role: DEMO_LOGIN.role,
    builderIds: [...DEMO_LOGIN.builderIds],
    createdAt: new Date().toISOString(),
  }
}

function publicUser(doc: AuthUserDoc) {
  return {
    email: doc.email,
    username: doc.username,
    role: doc.role,
    builderIds: Array.isArray(doc.builderIds) ? doc.builderIds : undefined,
  }
}

const BUILDER_FOLDERS: Record<string, string> = {
  'Suryam Developers': 'bld_suryam',
  'Horizon Developers': 'bld_horizon',
}

function canAccessBuilder(doc: AuthUserDoc, builderId: string): boolean {
  if (doc.role === 'admin') return true
  const ids = doc.builderIds
  if (!ids || ids.length === 0) return true
  if (ids.includes('*')) return true
  return ids.includes(builderId)
}

/** Require login + builder scope for project files under /Projects/{builder}/… */
async function gateProjectAsset(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response | null> {
  if (!env.MONGODB_URI?.trim() || !env.JWT_SECRET?.trim()) return null

  // JWT only — never hit Atlas per ortho/DEM/GLB (was the main latency tax).
  const user = await userFromCookie(request, env, { jwtOnly: true })
  if (!user) {
    return json({ error: 'Sign in to open project files.' }, 401)
  }

  const parts = url.pathname.split('/').filter(Boolean)
  const folder = decodeURIComponent(parts[1] ?? '')
  const builderId = BUILDER_FOLDERS[folder]
  if (!builderId) {
    if (user.role === 'admin') return null
    return json({ error: 'Not allowed for this project pack.' }, 403)
  }
  if (!canAccessBuilder(user, builderId)) {
    return json({ error: 'Not allowed for this builder.' }, 403)
  }
  return null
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

/** Cache survey binaries in the browser; filenames are dated and treated as immutable. */
function withCacheHeaders(res: Response, pathname: string): Response {
  if (!res.ok) return res
  const lower = pathname.toLowerCase()
  const heavy =
    lower.endsWith('.glb') ||
    lower.endsWith('.gltf') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.dxf') ||
    lower.endsWith('.pdf')
  if (!heavy) return res
  const headers = new Headers(res.headers)
  headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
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
