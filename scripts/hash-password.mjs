/**
 * Generate passwordHash + passwordSalt for a MongoDB users document.
 * Keep iterations in sync with worker/authCrypto.ts (PBKDF2_ITERATIONS).
 *
 * Usage:
 *   node scripts/hash-password.mjs "YourPasswordHere"
 */
import { randomBytes, pbkdf2Sync } from 'node:crypto'

const PBKDF2_ITERATIONS = 20_000
const SALT_BYTES = 16
const KEY_BYTES = 32

const password = process.argv[2]
if (!password) {
  console.error('Usage: node scripts/hash-password.mjs "YourPasswordHere"')
  process.exit(1)
}

const salt = randomBytes(SALT_BYTES)
const hash = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_BYTES, 'sha256')

const doc = {
  email: 'partner@example.com',
  username: 'partner01',
  passwordHash: hash.toString('hex'),
  passwordSalt: salt.toString('hex'),
  role: 'viewer',
  createdAt: new Date().toISOString(),
}

console.log('\nInsert this document into MongoDB → progress_mapping.users\n')
console.log(JSON.stringify(doc, null, 2))
console.log('\nEdit email / username / role, then Insert Document in Atlas.\n')
