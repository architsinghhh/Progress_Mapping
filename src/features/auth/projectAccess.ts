import type { AuthUser } from '@/services/auth/authApi'

/** Builder folders under public/Projects/{folder}/… */
export const BUILDER_ASSET_FOLDERS: Record<string, string> = {
  bld_suryam: 'Suryam Developers',
  bld_horizon: 'Horizon Developers',
}

export function folderToBuilderId(folder: string): string | null {
  const name = folder.trim()
  for (const [id, label] of Object.entries(BUILDER_ASSET_FOLDERS)) {
    if (label === name) return id
  }
  return null
}

/**
 * Who may open a builder.
 * - local bypass / no session gating: all
 * - admin or builderIds includes '*': all
 * - missing builderIds (legacy Mongo docs): all, until scoped in Atlas
 * - otherwise only listed builder ids
 */
export function canAccessBuilder(
  user: AuthUser | null,
  builderId: string | undefined,
  bypass: boolean,
): boolean {
  if (!builderId) return false
  if (bypass) return true
  if (!user) return false
  if (user.role === 'admin') return true
  const ids = user.builderIds
  if (!ids || ids.length === 0) return true
  if (ids.includes('*')) return true
  return ids.includes(builderId)
}

export function filterAllowedBuilders<T extends { id: string }>(
  builders: T[],
  user: AuthUser | null,
  bypass: boolean,
): T[] {
  return builders.filter((b) => canAccessBuilder(user, b.id, bypass))
}

export function filterAllowedProjects<T extends { builderId: string }>(
  projects: T[],
  user: AuthUser | null,
  bypass: boolean,
): T[] {
  return projects.filter((p) => canAccessBuilder(user, p.builderId, bypass))
}
