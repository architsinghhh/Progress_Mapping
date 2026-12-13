/**
 * Generate passwordHash + passwordSalt for a MongoDB users document.
 * Keep iterations in sync with worker/authCrypto.ts (PBKDF2_ITERATIONS).
 *
 * Usage:
 *   node scripts/hash-password.mjs <password> [builderId] [username] [email]
 *
 * Examples:
 *   node scripts/hash-password.mjs ajnhawk bld_suryam ajnhawk ajnhawk@demo.local
 *   node scripts/hash-password.mjs secret bld_horizon horizon01 horizon@example.com
 *   node scripts/hash-password.mjs secret '*' admin admin@example.com
 *
 * Builder ids:
 *   bld_suryam   → The Sage + By the Waters
 *   bld_horizon  → Horizon demo sites
 *   *            → every builder (admin-style viewer)
 *
 * Important: username + email are stored lowercase (login also lowercases input).
 */
import { randomBytes, pbkdf2Sync } from 'node:crypto'

const PBKDF2_ITERATIONS = 20_000
const SALT_BYTES = 16
const KEY_BYTES = 32

const password = process.argv[2]
const builderArg = process.argv[3]
const usernameArg = process.argv[4]
const emailArg = process.argv[5]

if (!password) {
  console.error(
    'Usage: node scripts/hash-password.mjs <password> [bld_suryam|bld_horizon|*] [username] [email]',
  )
  process.exit(1)
}

const salt = randomBytes(SALT_BYTES)
const hash = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_BYTES, 'sha256')

const builderIds = builderArg
  ? builderArg.split(',').map((s) => s.trim()).filter(Boolean)
  : undefined

const defaultUsername = builderArg === 'bld_horizon' ? 'horizon01' : 'suryam01'
const defaultEmail =
  builderArg === 'bld_horizon' ? 'horizon@example.com' : 'suryam@example.com'

const username = String(usernameArg || defaultUsername).trim().toLowerCase()
const email = String(emailArg || defaultEmail).trim().toLowerCase()

const doc = {
  email,
  username,
  passwordHash: hash.toString('hex'),
  passwordSalt: salt.toString('hex'),
  role: 'viewer',
  ...(builderIds ? { builderIds } : {}),
  createdAt: new Date().toISOString(),
}

console.log('\nInsert this document into MongoDB → database progress_mapping → collection users\n')
console.log(JSON.stringify(doc, null, 2))
console.log(
  `\nLogin with username "${username}" (or email "${email}") and the password you passed.\n` +
    'Atlas steps:\n' +
    '  1. Browse Collections → progress_mapping → users\n' +
    '  2. Delete any old demo users you do not want\n' +
    '  3. Insert Document → {} → paste the JSON above (replace all)\n' +
    '  4. Confirm email + username are lowercase, and passwordHash/passwordSalt are long hex strings\n' +
    'Scope:\n' +
    '  builderIds: ["bld_suryam"]   → Sage + By the Waters only\n' +
    '  builderIds: ["bld_horizon"]  → Horizon dummy sites only\n' +
    '  omit builderIds or ["*"]     → all builders\n' +
    '  role: "admin"                → all builders even without builderIds\n',
)
