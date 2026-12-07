/**
 * Generate passwordHash + passwordSalt for a MongoDB users document.
 * Keep iterations in sync with worker/authCrypto.ts (PBKDF2_ITERATIONS).
 *
 * Usage:
 *   node scripts/hash-password.mjs "YourPasswordHere"
 *   node scripts/hash-password.mjs "YourPasswordHere" bld_suryam
 *   node scripts/hash-password.mjs "YourPasswordHere" bld_horizon
 *   node scripts/hash-password.mjs "YourPasswordHere" '*'
 *
 * Builder ids:
 *   bld_suryam   → The Sage + By the Waters
 *   bld_horizon  → Horizon demo sites
 *   *            → every builder (admin-style viewer)
 */
import { randomBytes, pbkdf2Sync } from 'node:crypto'

const PBKDF2_ITERATIONS = 20_000
const SALT_BYTES = 16
const KEY_BYTES = 32

const password = process.argv[2]
const builderArg = process.argv[3]
if (!password) {
  console.error(
    'Usage: node scripts/hash-password.mjs "YourPasswordHere" [bld_suryam|bld_horizon|*]',
  )
  process.exit(1)
}

const salt = randomBytes(SALT_BYTES)
const hash = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_BYTES, 'sha256')

const builderIds = builderArg
  ? builderArg.split(',').map((s) => s.trim()).filter(Boolean)
  : undefined

const doc = {
  email: builderArg === 'bld_horizon' ? 'horizon@example.com' : 'suryam@example.com',
  username: builderArg === 'bld_horizon' ? 'horizon01' : 'suryam01',
  passwordHash: hash.toString('hex'),
  passwordSalt: salt.toString('hex'),
  role: 'viewer',
  ...(builderIds ? { builderIds } : {}),
  createdAt: new Date().toISOString(),
}

console.log('\nInsert this document into MongoDB → progress_mapping.users\n')
console.log(JSON.stringify(doc, null, 2))
console.log(
  '\nEdit email / username, then Insert Document in Atlas.\n' +
    'Scope:\n' +
    '  builderIds: ["bld_suryam"]   → Sage + By the Waters only\n' +
    '  builderIds: ["bld_horizon"]  → Horizon dummy sites only\n' +
    '  omit builderIds or ["*"]     → all builders\n' +
    '  role: "admin"                → all builders even without builderIds\n',
)
