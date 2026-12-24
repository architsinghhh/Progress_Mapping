import {
  BY_THE_WATERS_SITE_GLB,
  BY_THE_WATERS_SITE_GLB_PRIOR,
  SAGE_SITE_GLB,
  SAGE_SITE_GLB_PRIOR,
} from '@/services/projects/projectAssets'

export type ModelStageEntry = {
  id: string
  label: string
  subtitle?: string
  missionHint?: string
  /** Empty site / scratch baseline — no GLB required */
  blank?: boolean
  /** Extra yaw (deg) for ortho nadir capture — align roads across exports */
  orthoYawDeg?: number
  driveFileId?: string
  driveUrl?: string
  localPath?: string
  ready?: boolean
  notes?: string
}

export type ModelIndex = {
  project?: string
  defaultStageId?: string
  stages: ModelStageEntry[]
}

const SOURCE_VERSION = 'stages7-byname'

/** Proxy URL for a stage GLB (Vite streams from Drive / disk cache). */
export function driveModelUrlForStage(stageId: string): string {
  return `/api/drive-model?stage=${encodeURIComponent(stageId)}&v=${SOURCE_VERSION}`
}

export async function fetchModelIndex(): Promise<ModelIndex> {
  const res = await fetch(`/api/drive-model/index?v=${SOURCE_VERSION}`, { credentials: 'same-origin' })
  if (!res.ok) {
    // Fallback: static public copy (works even if plugin is down)
    const local = await fetch(`/models/model-index.json?v=${SOURCE_VERSION}`)
    if (!local.ok) throw new Error('Could not load model index')
    return (await local.json()) as ModelIndex
  }
  return (await res.json()) as ModelIndex
}

export function pickDefaultStage(index: ModelIndex): ModelStageEntry | null {
  const stages = index.stages ?? []
  return (
    stages.find((s) => s.id === index.defaultStageId && s.ready) ??
    stages.find((s) => s.ready) ??
    stages[stages.length - 1] ??
    null
  )
}

export const SITE_GLB_USES_DRIVE = true
export const SITE_GLB_SOURCE_LABEL = 'Cloud model stages'

/** @deprecated use driveModelUrlForStage — kept for SiteGlbModel preload of default */
export const SITE_GLB_URL = driveModelUrlForStage('final')

export type LocalGlbAsset = {
  id: string
  label: string
  /** Public URL under /public */
  url: string
  notes?: string
}

/** Date encoded in a local GLB id (`sage_site_2026_11_02` → `2026-11-02`). */
export function localGlbAssetDate(asset: LocalGlbAsset): string | null {
  const m = asset.id.match(/(\d{4})_(\d{2})_(\d{2})$/)
  if (!m) return null
  return `${m[1]}-${m[2]}-${m[3]}`
}

/** Mission index for a model date: exact match, else latest mission on or before that date. */
export function missionIndexForDate(
  missions: { date: string }[],
  day: string | null | undefined,
): number {
  if (!missions.length) return 0
  if (!day) return missions.length - 1
  const target = day.slice(0, 10)
  const exact = missions.findIndex((m) => m.date.slice(0, 10) === target)
  if (exact >= 0) return exact
  let best = -1
  for (let i = 0; i < missions.length; i++) {
    if ((missions[i]?.date.slice(0, 10) ?? '') <= target) best = i
  }
  return best >= 0 ? best : 0
}

/** Latest local GLB on or before the project timeline date. */
export function localGlbAssetForDate(
  assets: LocalGlbAsset[],
  missionDate: string | undefined | null,
): LocalGlbAsset | undefined {
  if (!assets.length) return undefined
  if (!missionDate) return assets[assets.length - 1] ?? assets[0]
  const day = missionDate.slice(0, 10)
  const dated = assets
    .map((asset) => ({ asset, date: localGlbAssetDate(asset) }))
    .filter((row): row is { asset: LocalGlbAsset; date: string } => Boolean(row.date))
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!dated.length) return assets[0]
  const onOrBefore = dated.filter((row) => row.date <= day)
  return (onOrBefore.at(-1) ?? dated[0])?.asset
}

/** Local static GLBs per project (not the Greenfield Drive stage pipeline). */
export function localGlbAssetsForProject(projectId: string | undefined): LocalGlbAsset[] {
  if (projectId === 'prj_sage_repose') {
    // Default open = November (cleaner mesh); December available as a switch.
    return [
      {
        id: 'sage_site_2026_11_02',
        label: 'Site 3D · 02 Nov 2026',
        url: SAGE_SITE_GLB_PRIOR,
        notes: 'Projects / Suryam / The Sage / models',
      },
      {
        id: 'sage_site_2026_12_01',
        label: 'Site 3D · 01 Dec 2026',
        url: SAGE_SITE_GLB,
        notes: 'Projects / Suryam / The Sage / models',
      },
    ]
  }
  if (projectId === 'prj_by_the_waters') {
    return [
      {
        id: 'btw_site_2026_11_02',
        label: 'Site 3D · 02 Nov 2026',
        url: BY_THE_WATERS_SITE_GLB_PRIOR,
        notes: 'Projects / Suryam / By the Waters / models',
      },
      {
        id: 'btw_site_2026_12_01',
        label: 'Site 3D · 01 Dec 2026',
        url: BY_THE_WATERS_SITE_GLB,
        notes: 'Projects / Suryam / By the Waters / models',
      },
    ]
  }
  return []
}
