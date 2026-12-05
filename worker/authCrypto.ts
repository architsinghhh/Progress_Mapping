/** Tuned for Workers free CPU budget; raise if you move to paid Workers. */
const PBKDF2_ITERATIONS = 20_000
const SALT_BYTES = 16
const KEY_BYTES = 32

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const key = await deriveKey(password, salt)
  return { salt: bytesToHex(salt), hash: bytesToHex(key) }
}

export async function verifyPassword(
  password: string,
  saltHex: string,
  hashHex: string,
): Promise<boolean> {
  const key = await deriveKey(password, hexToBytes(saltHex))
  const expected = hexToBytes(hashHex)
  if (key.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < key.length; i++) diff |= key[i]! ^ expected[i]!
  return diff === 0
}

async function deriveKey(password: string, salt: Uint8Array): Promise<Uint8Array> {
  const enc = new TextEncoder()
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      // BufferSource typing differs across DOM vs Workers; Uint8Array is accepted at runtime.
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    KEY_BYTES * 8,
  )
  return new Uint8Array(bits)
}

export async function signJwt(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSec = 60 * 60 * 24 * 7,
): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' }
  const now = Math.floor(Date.now() / 1000)
  const body = { ...payload, iat: now, exp: now + expiresInSec }
  const enc = new TextEncoder()
  const h = base64Url(enc.encode(JSON.stringify(header)))
  const p = base64Url(enc.encode(JSON.stringify(body)))
  const data = `${h}.${p}`
  const key = await importHmacKey(secret)
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data))
  return `${data}.${base64Url(new Uint8Array(sig))}`
}

export async function verifyJwt(
  token: string,
  secret: string,
): Promise<Record<string, unknown> | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [h, p, s] = parts
  const enc = new TextEncoder()
  const key = await importHmacKey(secret)
  const data = `${h}.${p}`
  const sig = base64UrlToBytes(s!)
  const ok = await crypto.subtle.verify('HMAC', key, sig as BufferSource, enc.encode(data))
  if (!ok) return null
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(p!))) as Record<
      string,
      unknown
    >
    const exp = typeof payload.exp === 'number' ? payload.exp : 0
    if (exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

function base64Url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4))
  const bin = atob(padded + pad)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
