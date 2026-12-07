import { MongoClient, type Db } from 'mongodb'

export type AuthUserDoc = {
  email: string
  username: string
  passwordHash: string
  passwordSalt: string
  role: 'admin' | 'viewer'
  /**
   * Builders this login may open.
   * Omit / empty / ['*'] = all (legacy + admin-style).
   * Example: ['bld_suryam'] or ['bld_horizon']
   */
  builderIds?: string[]
  createdAt: string
}

let cachedClient: MongoClient | null = null
let cachedUri: string | null = null

export async function getDb(uri: string): Promise<Db> {
  if (!cachedClient || cachedUri !== uri) {
    cachedClient = new MongoClient(uri)
    cachedUri = uri
    await cachedClient.connect()
  }
  return cachedClient.db('progress_mapping')
}

export function usersCollection(db: Db) {
  return db.collection<AuthUserDoc>('users')
}
