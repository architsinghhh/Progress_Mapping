import type { LayerType, SurveyMission } from '@/entities/types'
import { projectAssetUrl } from '@/services/projects/projectAssets'

export type SurveyOrtho = {
  id: string
  /** ISO date YYYY-MM-DD from filename */
  date: string
  label: string
  fileName: string
  url: string
}

/**
 * Survey orthomosaics under Projects/.../orthos/
 * Filename must start with DD-MM-YYYY (or DD_MM_YYYY) — used for timeline order.
 */
const ORTHO_FILES: Record<string, string[]> = {
  prj_sage_repose: [
    '02-11-2026_TBSR_Clipped_Orthomosaic_withoutbackground.png',
    // Prefer underscore name (no space) for reliable CDN/fetch in Mark zones
    '01-12-2026_TBSR_clipped_ortho_withoutbackground.png',
  ],
  prj_by_the_waters: [
    '02-11-2026_By_The _waters_orthomosaic_Deceimeted.jpg',
    '01-12-2026_BTW_Orthomosaic_Clipped.jpg',
  ],
}

/** Parse leading DD-MM-YYYY / DD_MM_YYYY from an ortho filename. */
export function parseOrthoDateFromFileName(fileName: string): string | null {
  const m = fileName.trim().match(/^(\d{1,2})[-_](\d{1,2})[-_](\d{4})/)
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  const year = Number(m[3])
  if (!day || !month || month > 12 || day > 31) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function formatOrthoLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    (m ?? 1) - 1
  ]
  return `${d} ${mon} ${y}`
}

/** Orthos for a project, oldest → newest by filename date. */
export function surveyOrthosForProject(projectId: string | undefined | null): SurveyOrtho[] {
  if (!projectId) return []
  const files = ORTHO_FILES[projectId] ?? []
  const list: SurveyOrtho[] = []
  for (const fileName of files) {
    const date = parseOrthoDateFromFileName(fileName)
    if (!date) continue
    const url = projectAssetUrl(projectId, 'orthos', fileName)
    if (!url) continue
    list.push({
      id: `ortho_${date}_${fileName}`,
      date,
      label: formatOrthoLabel(date),
      fileName,
      url,
    })
  }
  list.sort((a, b) => a.date.localeCompare(b.date))
  return list
}

export function hasSurveyOrthos(projectId: string | undefined | null): boolean {
  return surveyOrthosForProject(projectId).length > 0
}

/** Latest survey ortho URL — stable for Mark zones (ignore timeline scrub). */
export function latestOrthoUrl(projectId: string | undefined | null): string | null {
  return orthoUrlForMissionDate(projectId, undefined)
}

/**
 * Pick ortho for a mission date: exact match, else latest ortho on/before that date.
 * Earlier status snapshots with no prior flight return null (pending).
 */
export function orthoUrlForMissionDate(
  projectId: string | undefined | null,
  missionDate: string | undefined,
): string | null {
  const list = surveyOrthosForProject(projectId)
  if (!list.length) return null
  if (!missionDate) return list[list.length - 1]?.url ?? null
  const day = missionDate.slice(0, 10)
  const exact = list.find((o) => o.date === day)
  if (exact) return exact.url
  const onOrBefore = list.filter((o) => o.date <= day)
  if (onOrBefore.length) return onOrBefore[onOrBefore.length - 1]!.url
  return null
}

/** Attach ortho layers / missing ortho-only checkpoints from dated files. */
export function enrichMissionsWithOrthos(
  missions: SurveyMission[],
  projectId: string,
): SurveyMission[] {
  const orthos = surveyOrthosForProject(projectId)
  if (!orthos.length) return missions

  const orthoDates = new Set(orthos.map((o) => o.date))
  const next = missions.map((m) => {
    const day = m.date.slice(0, 10)
    if (!orthoDates.has(day)) return m
    const layers = Array.from(new Set<LayerType>([...(m.layers ?? []), 'ortho']))
    return { ...m, layers }
  })

  const existing = new Set(next.map((m) => m.date.slice(0, 10)))
  for (const o of orthos) {
    if (existing.has(o.date)) continue
    next.push({
      id: `ortho_snap_${o.date}`,
      date: o.date,
      label: o.label,
      dayOffset: 0,
      notes: o.fileName,
      layers: ['ortho'],
    })
  }

  next.sort((a, b) => a.date.localeCompare(b.date))
  return next.map((m, i) => ({ ...m, dayOffset: i }))
}
